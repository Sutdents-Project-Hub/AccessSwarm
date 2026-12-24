import { parse } from 'parse5'
import { z } from 'zod'
import { inputHtml, methodSchema, sourceSchema, taskSchema } from './contracts'
import type {
  Barrier, BoardState, Event, EventPayload, Method, Outcome, PagePort, Patch, Source, Task,
} from './contracts'
import { proposeRule, unifiedDiff } from './developer'
import { collectBarriers, explore, replay } from './explorer'
import { attr, elements, nodeText, preparePage } from './page/html'
import { review } from './reviewer'
import { manualChecksFor, verificationStatusFor } from './verification'

export const modelProposalSchema = z.strictObject({
  barrier: z.object({ kind: z.string(), selector: z.string(), evidence: z.string() }),
  source: z.string(),
  consent: z.literal(true),
})
export const modelAnswerSchema = z.strictObject({ after: inputHtml })
export type ModelProposal = z.infer<typeof modelProposalSchema>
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

function scriptSignatures(html: string): string[] {
  return elements(parse(html)).filter((node) => node.tagName === 'script')
    .map((script) => JSON.stringify([attr(script, 'type'), attr(script, 'src'), nodeText(script)]))
}

async function proposeModel(source: Source, barrier: Barrier, attempt: number, proposer: Proposer): Promise<Patch> {
  if (new TextEncoder().encode(source.html).length > 12 * 1024) throw new Error('Source exceeds the 12 KiB proposal limit.')
  const { after } = modelAnswerSchema.parse(await proposer({
    source: source.html, consent: true,
    barrier: { kind: barrier.kind, selector: barrier.selector, evidence: barrier.evidence },
  }))
  if (after === source.html) throw new Error('Proposal did not change the source.')
  if (source.mode === 'fixture' && JSON.stringify(scriptSignatures(after)) !== JSON.stringify(scriptSignatures(source.html))) {
    throw new Error('Proposal changed executable fixture code.')
  }
  return {
    id: barrier.id + '/' + attempt, barrierId: barrier.id, attempt, strategy: 'model-proposal', author: 'model',
    before: source.html, after, diff: unifiedDiff(source.html, after),
  }
}

export interface RunOptions {
  source: Source
  tasks?: Task[]
  method?: Method
  seed?: number
  onEvent?: (event: Event) => void
  model?: { consent: true; propose: Proposer }
}

export async function runSwarm(port: PagePort, options: RunOptions): Promise<Outcome> {
  const source = sourceSchema.parse(options.source)
  const tasks = options.tasks && z.array(taskSchema).parse(options.tasks)
  const method = methodSchema.parse(options.method ?? 'swarm')
  const seed = z.int().parse(options.seed ?? 0)
  const events: Event[] = []
  const board = new Map<string, BoardState>()
  const append = (taskId: string, payload: EventPayload) => {
    const seq = events.length + 1
    const event = immutable(structuredClone({ seq, at: seq, taskId, ...payload }))
    events.push(event)
    options.onEvent?.(event)
  }
  const transition = (barrier: Barrier, state: BoardState, reason?: string) => {
    const before = board.get(barrier.id)
    if ((!before && state !== 'ready') || (before && !allowedTransitions[before].includes(state))) {
      throw new Error('Invalid board transition for ' + barrier.id + '.')
    }
    board.set(barrier.id, state)
    append(barrier.taskIds[0] ?? barrier.id, {
      type: 'board.changed', agent: 'coordinator', data: { barrierId: barrier.id, state, ...(reason && { reason }) },
    })
  }

  append('run', { type: 'run.started', agent: 'coordinator', data: { method, seed } })
  const starting = await explore(port, source, tasks, method !== 'scanner')
  const baseline = { inspection: starting.inspection, results: starting.results }
  let latest = baseline
  let accepted = source
  append('run', {
    type: 'explorer.completed', agent: 'explorer',
    data: { tasks: baseline.results, barriers: starting.barriers, inspection: baseline.inspection },
  })
  if (method !== 'scanner') {
    const ordered = [...starting.barriers].sort((left, right) =>
      Number(right.severity === 'blocks') - Number(left.severity === 'blocks'),
    )
    let revision = 0
    const blockedAt = new Map<string, number>()
    const priorProposal = new Map<string, Patch>()
    const reconsidered = new Set<string>()

    function pending(barrier: Barrier) {
      return collectBarriers(latest.inspection, starting.tasks, latest.results).some((entry) => entry.id === barrier.id)
    }

    async function attemptRepair(barrier: Barrier, attempt: number, tried: Set<string>, retry?: Patch): Promise<boolean> {
      transition(barrier, 'running')
      let patch = proposeRule(accepted, barrier, attempt, tried, retry?.strategy)
      if (!patch && method === 'swarm' && options.model?.consent && !tried.has('model-proposal')
        && (!retry || retry.author === 'model')) {
        try {
          patch = await proposeModel(accepted, barrier, attempt, options.model.propose)
        } catch {
          append(barrier.taskIds[0] ?? barrier.id, {
            type: 'developer.skipped', agent: 'developer',
            data: { barrierId: barrier.id, reason: 'Model unavailable or rejected. Using rule-based evidence.' },
          })
        }
      }
      if (!patch) {
        transition(barrier, 'blocked', 'No remaining automatic repair matches the available evidence.')
        return true
      }
      const taskId = barrier.taskIds[0] ?? barrier.id
      tried.add(patch.strategy)
      priorProposal.set(barrier.id, patch)
      append(taskId, { type: 'developer.proposed', agent: 'developer', data: patch })
      const candidate = { ...accepted, html: patch.after }
      if (method === 'single-pass') {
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
        latest = { inspection: checked.inspection, results: checked.results }
        revision++
        transition(barrier, 'done')
        return true
      }
      transition(barrier, attempt >= 3 ? 'blocked' : 'ready', checked.verdict.reason)
      return attempt >= 3
    }

    for (const barrier of ordered) {
      transition(barrier, 'ready')
      if (!pending(barrier)) {
        transition(barrier, 'done', 'An earlier accepted patch resolved this check.')
        continue
      }
      const tried = new Set<string>()
      const attempts = method === 'single-pass' ? 1 : 3
      for (let attempt = 1; attempt <= attempts; attempt++) {
        if (await attemptRepair(barrier, attempt, tried)) break
      }
      if (board.get(barrier.id) === 'blocked') blockedAt.set(barrier.id, revision)
    }

    // A later accepted revision can satisfy a dependency the original proposal encountered.
    // Each blocked card is reconsidered once, and only the fresh review can approve it.
    while (method === 'swarm') {
      const barrier = ordered.find((entry) => board.get(entry.id) === 'blocked'
        && !reconsidered.has(entry.id) && (blockedAt.get(entry.id) ?? revision) < revision)
      if (!barrier) break
      if (!pending(barrier)) {
        transition(barrier, 'done', 'A later accepted repair resolved this check.')
        continue
      }
      reconsidered.add(barrier.id)
      const retry = priorProposal.get(barrier.id)
      if (!retry && !options.model?.consent && !proposeRule(accepted, barrier, 4, new Set())) continue
      transition(barrier, 'ready', 'Reconsideration 1/1 after a later repair changed the accepted page.')
      await attemptRepair(barrier, 4, new Set(), retry)
    }
  }
  if (method === 'single-pass' && accepted.html !== source.html) {
    latest = { inspection: await port.inspect(accepted, true), results: await replay(port, accepted, starting.tasks) }
  }
  const remaining = collectBarriers(latest.inspection, method === 'scanner' ? [] : starting.tasks, latest.results)
  const remainingIds = new Set(remaining.map((barrier) => barrier.id))
  for (const barrier of starting.barriers) {
    if (board.get(barrier.id) === 'blocked' && !remainingIds.has(barrier.id)) {
      transition(barrier, 'done', 'Final checks show that another accepted patch resolved this finding.')
    }
  }
  append('run', { type: 'run.finished', agent: 'coordinator', data: {
    passedTasks: latest.results.filter((result) => result.pass).length,
    totalTasks: starting.tasks.length, handoffs: [...board.values()].filter((state) => state === 'blocked').length,
  } })
  const navigation = port.navigationNotices?.()
  const manualChecks = manualChecksFor(starting.inspection, [...baseline.results, ...latest.results], navigation)
  const verificationStatus = verificationStatusFor(manualChecks, remaining.length > 0
    || latest.results.some((result) => !result.pass), method !== 'scanner')
  return {
    method, seed, html: accepted.html, diff: unifiedDiff(source.html, accepted.html),
    events: Object.freeze(events), tasks: starting.tasks,
    exclusions: preparePage(source).exclusions,
    before: baseline.results, after: latest.results,
    beforeInspection: baseline.inspection, afterInspection: latest.inspection,
    remaining, manualChecks, verificationStatus, ...(navigation && { navigation }),
  }
}
