import { z } from 'zod'
import { modelAnswerSchema, modelMetaSchema, modelProposalSchema, methodSchema, sourceSchema, taskSchema } from './contracts'
import type {
  Barrier, BoardState, Event, EventPayload, ManualCheck, Method, ModelProposal, Outcome, PagePort, Patch, Source, Stopped, Task,
} from './contracts'
import { defaultTimeBudgetMs, RunStopped, withBudget } from './budget'
import { proposeBest, proposeRule, unifiedDiff } from './developer'
import { effortNotes } from './effort'
import { collectBarriers, explore, replay } from './explorer'
import { applyEdits, excerpt, wordsAdded } from './model'
import { preparePage } from './page/html'
import { review } from './reviewer'
import { hasEvidence, manualChecksFor, verificationStatusFor } from './verification'

export { modelAnswerSchema, modelProposalSchema } from './contracts'
export type { ModelProposal } from './contracts'
export type Proposer = (request: ModelProposal) => Promise<unknown>

const allowedTransitions: Record<BoardState, readonly BoardState[]> = {
  ready: ['running', 'done'],
  running: ['review', 'blocked', 'done'],
  review: ['ready', 'blocked', 'done'],
  blocked: ['ready', 'done'],
  done: [],
}

function immutable<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) immutable(child)
    Object.freeze(value)
  }
  return value
}

const runCallLimit = 6
const providerErrors = z.object({ error: z.enum([
  'timeout', 'rate-limit', 'refusal', 'incomplete', 'invalid-edits', 'no-edit', 'unavailable', 'budget', 'disabled',
]) })

export interface RunOptions {
  source: Source
  tasks?: Task[]
  method?: Method
  seed?: number
  onEvent?: (event: Event) => void
  model?: { consent: true; propose: Proposer }
  /** Cancels the run. Repairs accepted so far are returned. Rejects only when no first scan exists yet. */
  signal?: AbortSignal
  /** Total time for the run, five minutes by default. Cards that no longer fit are listed in `stopped`. */
  timeBudgetMs?: number
}

export async function runSwarm(unlimitedPort: PagePort, options: RunOptions): Promise<Outcome> {
  const budget = withBudget(unlimitedPort, z.number().positive().parse(options.timeBudgetMs ?? defaultTimeBudgetMs), options.signal)
  const { port } = budget
  let stopped: Stopped | undefined
  const source = sourceSchema.parse(options.source)
  const tasks = options.tasks && z.array(taskSchema).parse(options.tasks)
  const method = methodSchema.parse(options.method ?? 'swarm')
  const singlePass = method === 'single-pass' || method === 'single-pass-best'
  const seed = z.int().parse(options.seed ?? 0)
  const events: Event[] = []
  const board = new Map<string, BoardState>()
  const append = (taskId: string, payload: EventPayload) => {
    const seq = events.length + 1
    const event = immutable(structuredClone({ seq, at: seq, taskId, ...payload }))
    events.push(event)
    options.onEvent?.(event)
  }
  const cardLimit = 64
  const omitted = new Set<string>()
  let revision = 0
  const transition = (barrier: Barrier, state: BoardState, reason?: string) => {
    const before = board.get(barrier.id)
    if ((!before && state !== 'ready') || (before && !allowedTransitions[before].includes(state))) {
      throw new Error('Invalid board transition for ' + barrier.id + '.')
    }
    board.set(barrier.id, state)
    append(barrier.taskIds[0] ?? barrier.id, {
      type: 'board.changed', agent: 'coordinator', data: { barrierId: barrier.id, state, ...(reason && { reason }),
        ...(!before && revision > 0 && !starting.barriers.some((card) => card.id === barrier.id) && { discovered: barrier, revision }) },
    })
  }

  append('run', { type: 'run.started', agent: 'coordinator', data: { method, seed } })
  const starting = await explore(port, source, tasks, method !== 'scanner', budget.used)
  const baseline = { inspection: starting.inspection, results: starting.results }
  let latest = baseline
  let accepted = source
  append('run', {
    type: 'explorer.completed', agent: 'explorer',
    data: { tasks: baseline.results, barriers: starting.barriers, inspection: baseline.inspection },
  })
  const confirmations: ManualCheck[] = []
  if (method !== 'scanner') {
    const ordered = [...starting.barriers].sort((left, right) =>
      Number(right.severity === 'blocks') - Number(left.severity === 'blocks'),
    )
    for (const extra of ordered.splice(cardLimit)) omitted.add(extra.id)
    const known = new Set(ordered.map((card) => card.id))
    function discover() {
      // Review has already replayed every task and rescanned this exact revision.
      for (const finding of collectBarriers(latest.inspection, starting.tasks, latest.results)) {
        if (known.has(finding.id)) continue
        if (ordered.length >= cardLimit) { omitted.add(finding.id); continue }
        known.add(finding.id)
        ordered.push(finding)
        transition(finding, 'ready', 'New finding after accepted revision ' + revision + '.')
      }
    }
    const blockedAt = new Map<string, number>()
    let modelCalls = 0
    const calls = new Map<string, number>()
    const feedback = new Map<string, ModelProposal['feedback']>()
    const priorProposal = new Map<string, Patch>()
    const reconsidered = new Set<string>()
    /** The last proposal for a card that worked but left focus invisible. */
    const focusLost = new Map<string, string>()

    function pending(barrier: Barrier) {
      return collectBarriers(latest.inspection, starting.tasks, latest.results).some((entry) => entry.id === barrier.id)
    }

    async function attemptRepair(barrier: Barrier, attempt: number, tried: Set<string>, retry?: Patch): Promise<boolean> {
      transition(barrier, 'running')
      const taskId = barrier.taskIds[0] ?? barrier.id
      let patch = method === 'single-pass-best' ? proposeBest(accepted, barrier)
        : attempt <= 3 || retry ? proposeRule(accepted, barrier, attempt, tried, { only: retry?.strategy, focusLost: focusLost.get(barrier.id) }) : undefined
      if (!patch) {
        const call = (calls.get(barrier.id) ?? 0) + 1
        const skip = (reason: string, model?: Patch['model']) => {
          append(taskId, { type: 'developer.skipped', agent: 'developer', data: {
            barrierId: barrier.id, reason, ...(model && { model }),
          } })
          transition(barrier, 'blocked', reason)
          return true
        }
        if (method !== 'swarm' || !options.model?.consent) return skip('No matching rule remains. Model proposals are disabled.')
        if (retry || call > 2 || modelCalls >= runCallLimit) return skip('Model proposal limit reached.')
        const request = modelProposalSchema.safeParse({
          source: excerpt(accepted.html, barrier.selector), consent: true, feedback: feedback.get(barrier.id),
          barrier: { kind: barrier.kind, selector: barrier.selector, evidence: barrier.evidence },
        })
        if (!request.success) return skip('Source or evidence exceeds the model input limit (12 KiB).')
        calls.set(barrier.id, call)
        modelCalls++
        const { propose } = options.model
        try {
          const raw = await budget.limited(() => propose(request.data))
          const metadata = modelMetaSchema.strip().safeParse(raw)
          const model = metadata.success ? { ...metadata.data, call } : undefined
          const answer = modelAnswerSchema.safeParse(raw)
          if (!answer.success) {
            const error = providerErrors.safeParse(raw)
            return skip('Model proposal failed (' + (error.success ? error.data.error : 'invalid response') + ').', model)
          }
          const after = applyEdits(accepted.html, answer.data.edits)
          if (!after) return skip('Edits were ambiguous, overlapping, unchanged or changed executable content.', model)
          patch = { id: barrier.id + '/' + attempt, barrierId: barrier.id, attempt, strategy: 'model-proposal',
            author: 'model', model, before: accepted.html, after, diff: unifiedDiff(accepted.html, after) }
        } catch (error) {
          if (error instanceof RunStopped) throw error
          return skip('Model provider unavailable.')
        }
      }
      tried.add(patch.strategy)
      if (patch.author === 'rules') priorProposal.set(barrier.id, patch)
      append(taskId, { type: 'developer.proposed', agent: 'developer', data: patch })
      const candidate = { ...accepted, html: patch.after }
      if (singlePass) {
        accepted = candidate
        transition(barrier, 'done', 'Applied the first proposal without review.')
        return true
      }
      transition(barrier, 'review')
      const checked = await review(port, {
        patchId: patch.id,
        target: { kind: barrier.kind, selector: barrier.selector, taskIds: barrier.taskIds },
        original: accepted, candidate, tasks: starting.tasks,
      }, latest)
      append(taskId, { type: 'reviewer.decided', agent: 'reviewer', data: checked.verdict })
      if (checked.verdict.pass) {
        accepted = candidate
        if (patch.confirm) confirmations.push({ reason: 'uncertain', code: 'direct-reorder', selector: barrier.selector, description: patch.confirm })
        for (const { selector = barrier.selector, words } of patch.author === 'model' ? wordsAdded(patch.before, patch.after) : []) {
          confirmations.push({ reason: 'uncertain', code: 'model-words', selector, description: 'Words from the model: ' + words })
        }
        latest = { inspection: checked.inspection, results: checked.results }
        revision++
        transition(barrier, 'done')
        discover()
        return true
      }
      const passes = (name: string) => checked.verdict.checks.find((check) => check.name === name)?.pass
      if (passes('Target task or check') && passes('Visible focus') === false) focusLost.set(barrier.id, patch.strategy)
      else focusLost.delete(barrier.id)
      const failure = checked.results.find((row) => barrier.taskIds.includes(row.taskId) && !row.pass)
        ?? checked.results.find((row) => !row.pass)
      const step = failure?.steps.find((item) => !item.pass)
      feedback.set(barrier.id, {
        reason: (checked.verdict.reason ?? 'Independent review failed.').slice(0, 1024),
        ...(step && { step: { selector: step.selector, action: step.action, detail: step.detail.slice(0, 512) } }),
      })
      const stop = !!retry || (calls.get(barrier.id) ?? 0) >= 2 || (attempt >= 3 && !options.model?.consent)
      transition(barrier, stop ? 'blocked' : 'ready', stop && patch.author === 'model'
        ? 'Two model proposals failed review. ' + checked.verdict.reason : checked.verdict.reason)
      return stop
    }

    let cursor = 0
    async function work(card: Barrier, action: () => Promise<unknown>) {
      try { await action() } catch (error) {
        if (!(error instanceof RunStopped)) throw error
        const state = board.get(card.id)
        if (state === 'running' || state === 'review') transition(card, 'blocked', error.message + ' This repair was not reviewed.')
        interrupted = card.id
      }
    }
    let interrupted: string | undefined
    while (!budget.reason() && !interrupted) {
      if (cursor >= ordered.length) {
        if (method !== 'swarm') break
        const retryCard = ordered.find((entry) => board.get(entry.id) === 'blocked'
          && !reconsidered.has(entry.id) && (blockedAt.get(entry.id) ?? revision) < revision)
        if (!retryCard) break
        if (!pending(retryCard)) {
          transition(retryCard, 'done', 'A later accepted repair resolved this check.')
          continue
        }
        reconsidered.add(retryCard.id)
        const retry = priorProposal.get(retryCard.id)
        if (!retry) continue
        transition(retryCard, 'ready', 'Reconsideration 1/1 after a later repair changed the accepted page.')
        await work(retryCard, () => attemptRepair(retryCard, calls.has(retryCard.id) ? 6 : 4, new Set(), retry))
        continue
      }
      const card = ordered[cursor++]
      const barrier = collectBarriers(latest.inspection, starting.tasks, latest.results).find((entry) => entry.id === card.id) ?? card
      if (!board.has(barrier.id)) transition(barrier, 'ready')
      if (!pending(barrier)) {
        transition(barrier, 'done', 'An earlier accepted patch resolved this check.')
        continue
      }
      const tried = new Set<string>()
      const attempts = singlePass ? 1 : options.model?.consent ? 5 : 3
      await work(barrier, async () => {
        for (let attempt = 1; attempt <= attempts; attempt++) {
          if (await attemptRepair(barrier, attempt, tried)) break
        }
      })
      if (board.get(barrier.id) === 'blocked') blockedAt.set(barrier.id, revision)
    }
    const reason = budget.reason()
    const unprocessed = ordered.map((card) => card.id).filter((id) => id === interrupted || !['done', 'blocked'].includes(board.get(id) ?? 'ready'))
    if (reason && unprocessed.length) stopped = { reason, unprocessed }
  }
  if (singlePass && accepted.html !== source.html) {
    // Nothing was reviewed on the way, so without this last look there would be no result to report.
    if (budget.reason() === 'aborted') accepted = source
    else latest = { inspection: await unlimitedPort.inspect(accepted, true), results: await replay(unlimitedPort, accepted, starting.tasks) }
  }
  const early = budget.reason()
  if (!stopped && early && starting.inspection.uncertain?.some((check) => check.code === 'time-budget')) stopped = { reason: early, unprocessed: [] }
  if (stopped) confirmations.push({ reason: 'uncertain', code: 'time-budget', description: (stopped.reason === 'aborted' ? 'The run was cancelled' : 'The time for this run ran out')
    + ' with ' + stopped.unprocessed.length + ' findings not processed.' })
  const remaining = collectBarriers(latest.inspection, method === 'scanner' ? [] : starting.tasks, latest.results)
  const remainingIds = new Set(remaining.map((barrier) => barrier.id))
  for (const barrier of starting.barriers) {
    if (board.get(barrier.id) === 'blocked' && !remainingIds.has(barrier.id)) {
      transition(barrier, 'done', 'Final checks show that another accepted patch resolved this finding.')
    }
  }
  append('run', { type: 'run.finished', agent: 'coordinator', data: {
    passedTasks: latest.results.filter((result) => result.pass).length,
    cardLimit, omitted: omitted.size, totalTasks: starting.tasks.length, handoffs: [...board.values()].filter((state) => state === 'blocked').length,
    ...(stopped && { stopped }),
  } })
  const navigation = port.navigationNotices?.()
  const manualChecks = [...manualChecksFor(starting.inspection, [...baseline.results, ...latest.results], navigation), ...confirmations]
  const verificationStatus = verificationStatusFor(manualChecks, remaining.length > 0
    || latest.results.some((result) => !result.pass), method !== 'scanner' && hasEvidence(starting.inspection, starting.tasks))
  const effort = effortNotes(baseline.results, latest.results)
  return {
    method, seed, html: accepted.html, diff: unifiedDiff(source.html, accepted.html),
    events: Object.freeze(events), tasks: starting.tasks,
    exclusions: preparePage(source).exclusions,
    before: baseline.results, after: latest.results,
    beforeInspection: baseline.inspection, afterInspection: latest.inspection,
    remaining, manualChecks, verificationStatus, ...(navigation && { navigation }), ...(effort.length && { effort }), ...(stopped && { stopped }),
  }
}
