import type { Barrier, BarrierKind, Event, Inspection, Task, TaskResult } from '../../engine/contracts'
import { drawnLater } from './words'
import type { Attempt, Card, LogEntry, Reason, Scene, SceneKind } from './types'

const keyboardKinds: readonly BarrierKind[] = [
  'click-only-upload', 'custom-select', 'unreachable-menu', 'unreachable-control', 'failed-activation',
  'failed-submit', 'hover-menu', 'drag-only-ordering', 'focus-trap',
]
export const isKeyboardKind = (kind: BarrierKind) => keyboardKinds.includes(kind)
/** With more findings than this, only what stops a keyboard is drawn on the page. The lists still name everything. */
export const crowdedAt = 24

/** True when the time ran out before every control was tried, so a missing finding proves nothing. */
export const cutShort = (inspection: Inspection) => !!inspection.uncertain?.some((check) => check.code === 'time-budget')

const durations: Record<SceneKind, number> = {
  start: 700, stop: 200, found: 1500, take: 650, propose: 1700, hand: 650, step: 520,
  verdict: 1900, return: 900, accept: 800, person: 1300, late: 1200, words: 1500, finish: 600,
}

const countLines = (diff: string, sign: '+' | '-') => diff.split('\n')
  .filter((line) => line.startsWith(sign) && !line.startsWith(sign.repeat(3))).length

/** Turns the failing check and the failing step into one plain reason. */
export function explain(checks: Attempt['checks'], failing: TaskResult['steps'][number] | undefined): Reason {
  const failed = checks?.find((check) => !check.pass)
  if (failed?.name === 'Previously working steps') return { type: 'broke', count: failed.detail.split(', ').length }
  if (failed?.name === 'No new axe violations') return { type: 'new-problems', count: failed.detail.split(', ').length }
  if (failed?.name === 'Visible focus') return { type: 'focus-hidden' }
  if (failed?.name === 'Text entry') return { type: 'text-entry' }
  if (failed?.name === 'State styles') return { type: 'state-hidden' }
  if (failed?.name === 'Page scripts') return { type: 'script-broke' }
  if (failed?.detail.startsWith('One key press does more')) return { type: 'repeats' }
  if (!failing) return { type: 'unchanged' }
  if (!failing.reached) return { type: 'skipped' }
  if (failing.action === 'upload') return { type: 'picker' }
  if (failing.action === 'escape') return { type: 'escape' }
  if (failing.action === 'arrow-up') return { type: 'arrow' }
  if (failing.action === 'enter' || failing.action === 'space') return { type: 'enter' }
  return { type: 'unchanged' }
}

function skipReason(text: string): Reason {
  const model = /^Model (?:proposal failed \((.+)\)|provider unavailable|proposal limit)/i.exec(text)
  if (/^Edits were/.test(text)) return { type: 'model-failed', detail: 'not-allowed' }
  if (/^Source or evidence/.test(text)) return { type: 'model-failed', detail: 'too-large' }
  if (model) return { type: 'model-failed', detail: model[1] ?? (/limit/i.test(text) ? 'limit' : 'unavailable') }
  if (/no matching rule|no remaining automatic repair/i.test(text)) return { type: 'no-rule' }
  return { type: 'other', detail: text }
}

/**
 * Turns the engine's event stream into scenes. It only rearranges recorded facts:
 * nothing here runs a check, guesses a result or invents a message.
 */
export function createDirector(html: string) {
  const scenes: Scene[] = []
  let cards: Card[] = []
  let accepted = html
  let acceptedOrder: string[] = []
  let page = html
  let order: string[] = []
  let tasks = new Map<string, { task: Task; result: TaskResult }>()
  /** The last replay of every task on the accepted page. */
  let acceptedTasks = tasks
  /** The visitor added words, so this is a second look at a page whose cards are already on the board. */
  let again = false
  let probedOrder: string[] | undefined
  const barriers = new Map<string, Barrier>()

  const add = (kind: SceneKind, extra: Partial<Scene> = {}) => scenes.push({
    kind, duration: durations[kind], html: page, order, lit: order.length, cards,
    replayed: { task: '', steps: [] }, ...extra,
  })
  const update = (id: string, change: Partial<Card>) => {
    cards = cards.map((card) => card.id === id ? { ...card, ...change } : card)
  }
  const updateAttempt = (id: string, change: Partial<Attempt>) => {
    const card = cards.find((entry) => entry.id === id)
    if (card) update(id, { attempts: card.attempts.map((entry, index) => index === card.attempts.length - 1 ? { ...entry, ...change } : entry) })
  }
  const cardFor = (barrier: Barrier, late = false): Card => ({
    id: barrier.id, kind: barrier.kind, selector: barrier.selector, place: 'waiting', attempts: [],
    label: barrier.description ?? (barrier.dynamic ? drawnLater : barrier.selector), ...(barrier.kind === 'axe' && { evidence: barrier.evidence }), ...(late && { late }),
  })

  function replayTask(barrierId: string) {
    const barrier = barriers.get(barrierId)
    const linked = barrier?.taskIds.map((id) => tasks.get(id)).filter((entry) => entry !== undefined) ?? []
    return linked.find((entry) => !entry.result.pass) ?? linked[0]
  }

  function showReview(barrierId: string, agent: 'reviewer') {
    if (probedOrder) order = probedOrder
    const run = replayTask(barrierId)
    if (!run) return
    const steps: Task['steps'] = []
    for (const [index, result] of run.result.steps.entries()) {
      const step = run.task.steps[index]
      if (result.pass) steps.push(step)
      add('step', {
        agent, active: barrierId, replayed: { task: run.task.id, steps: [...steps] },
        step: { selector: result.selector, action: result.action, pass: result.pass, reached: result.reached, value: step.value },
      })
      if (!result.pass) break
    }
  }

  /** What the page looks like at the end: its only task done as far as a keyboard gets. */
  function ending(): Scene['replayed'] {
    const [only, ...others] = acceptedTasks.values()
    if (!only || others.length) return scenes.findLast((scene) => scene.kind === 'verdict' && scene.pass)?.replayed ?? { task: '', steps: [] }
    const stop = only.result.steps.findIndex((step) => !step.pass)
    return { task: only.task.id, steps: stop < 0 ? only.task.steps : only.task.steps.slice(0, stop) }
  }

  function push(entry: LogEntry) {
    if (entry.type === 'words') { described(entry); return }
    if (entry.type === 'probe') {
      if (entry.probe.call === 'inspect') probedOrder = entry.probe.order.map((node) => node.selector)
      if (entry.probe.call === 'task') tasks.set(entry.probe.task.id, entry.probe)
      return
    }
    const { event } = entry
    const last = scenes.at(-1)
    switch (event.type) {
      case 'run.started': if (!again) add('start', { agent: 'explorer', lit: 0 }); break
      case 'explorer.completed': explored(event); break
      case 'board.changed': moved(event, last); break
      case 'developer.proposed': {
        const { data } = event
        const card = cards.find((entry) => entry.id === data.barrierId)
        const attempt: Attempt = {
          number: again && card ? card.attempts.length + 1 : data.attempt, strategy: data.strategy, author: data.author, model: data.model, diff: data.diff,
          added: countLines(data.diff, '+'), removed: countLines(data.diff, '-'),
        }
        update(data.barrierId, { attempts: [...card?.attempts ?? [], attempt] })
        page = data.after
        tasks = new Map()
        probedOrder = undefined
        add('propose', { agent: 'developer', active: data.barrierId, attempt })
        break
      }
      case 'developer.skipped':
        update(event.data.barrierId, { reason: skipReason(event.data.reason) })
        break
      case 'reviewer.decided': {
        const id = cards.find((card) => event.data.patchId.startsWith(card.id + '/'))?.id ?? ''
        showReview(id, 'reviewer')
        const failing = replayTask(id)?.result.steps.find((step) => !step.pass)
        const reason = event.data.pass ? undefined : explain(event.data.checks, failing)
        updateAttempt(id, { passed: event.data.pass, checks: event.data.checks, reason })
        update(id, { reason })
        const previous = scenes.at(-1)
        add('verdict', {
          agent: 'reviewer', active: id, pass: event.data.pass, reason,
          replayed: previous?.replayed ?? { task: '', steps: [] }, step: previous?.kind === 'step' ? previous.step : undefined,
          attempt: cards.find((card) => card.id === id)?.attempts.at(-1),
        })
        if (event.data.pass) {
          accepted = page
          acceptedOrder = order
          acceptedTasks = tasks
        }
        break
      }
      case 'run.finished':
        page = accepted
        order = acceptedOrder
        add('finish', { totals: { passed: event.data.passedTasks, total: event.data.totalTasks, people: event.data.handoffs },
          replayed: ending() })
    }
  }

  function explored(event: Extract<Event, { type: 'explorer.completed' }>) {
    order = event.data.inspection.order.map((node) => node.selector)
    acceptedOrder = order
    acceptedTasks = tasks
    for (const barrier of event.data.barriers) barriers.set(barrier.id, barrier)
    if (again) { rescanned(event.data.barriers, cutShort(event.data.inspection)); return }
    // Long pages light several stops per beat so the walk never takes more than about three seconds.
    const stride = Math.max(1, Math.ceil(order.length / 14))
    for (let lit = stride; lit < order.length + stride; lit += stride) {
      add('stop', { agent: 'explorer', lit: Math.min(lit, order.length) })
    }
    cards = event.data.barriers.map((barrier) => cardFor(barrier))
    add('found', { agent: 'explorer', active: cards[0]?.id })
  }

  /** The visitor's words close their cards. The first run's ending gives way to the second look. */
  function described({ edits, html }: Extract<LogEntry, { type: 'words' }>) {
    const replayed = ending()
    if (scenes.at(-1)?.kind === 'finish') scenes.pop()
    again = true
    page = accepted = html
    order = acceptedOrder
    tasks = new Map()
    const words = new Map(edits.map(({ selector, text }) => [selector, text]))
    cards = cards.map((card) => card.kind === 'missing-alt' && words.has(card.selector)
      ? { ...card, place: 'done', reason: undefined, words: words.get(card.selector) } : card)
    add('words', { described: edits.length, replayed })
  }

  /** The second look keeps every card. It only notes what is gone, what came back and what is new. */
  function rescanned(found: Barrier[], partly: boolean) {
    const open = new Set(found.map((barrier) => barrier.id))
    const known = new Set(cards.map((card) => card.id))
    cards = cards.map((card) => open.has(card.id)
      ? card.place === 'done' ? { ...card, place: 'waiting' } : card
      : card.place === 'done' || partly ? card : { ...card, place: 'done', reason: undefined })
    const fresh = found.filter((barrier) => !known.has(barrier.id))
    if (!fresh.length) return
    cards = [...cards, ...fresh.map((barrier) => cardFor(barrier, true))]
    add('late', { agent: 'explorer', active: fresh[0].id })
  }

  function moved(event: Extract<Event, { type: 'board.changed' }>, last: Scene | undefined) {
    const { barrierId: id, state, reason, discovered } = event.data
    if (discovered && !cards.some((card) => card.id === id)) {
      barriers.set(id, discovered)
      cards = [...cards, cardFor(discovered, true)]
      add('late', { agent: 'explorer', active: id })
      return
    }
    const card = cards.find((entry) => entry.id === id)
    if (!card) return
    if (state === 'running') {
      page = accepted
      order = acceptedOrder
      // After a rejection the card is already back on this desk.
      const waiting = card.place !== 'developer'
      update(id, { place: 'developer', reason: undefined })
      if (waiting) add('take', { agent: 'developer', active: id })
    } else if (state === 'review') {
      update(id, { place: 'reviewer' })
      add('hand', { agent: 'reviewer', active: id })
    } else if (state === 'ready') {
      if (card.place === 'waiting') return
      const returning = card.place === 'reviewer'
      page = accepted
      order = acceptedOrder
      update(id, { place: returning ? 'developer' : 'waiting', ...(!returning && { retried: true }) })
      if (returning) add('return', { agent: 'developer', active: id, reason: card.reason })
    } else if (state === 'done') {
      update(id, { place: 'done', reason: undefined })
      add('accept', { agent: last?.agent, active: id, replayed: last?.replayed ?? { task: '', steps: [] } })
    } else {
      page = accepted
      order = acceptedOrder
      update(id, { place: 'person', reason: card.reason ?? (reason ? skipReason(reason) : undefined) })
      add('person', { active: id, reason: cards.find((entry) => entry.id === id)?.reason })
    }
  }

  /** The closing scene follows the engine's last word on every card, whatever ended the check. */
  function settle(remaining: readonly Barrier[]) {
    const last = scenes.at(-1)
    if (last?.kind !== 'finish') return
    const open = new Set(remaining.map((barrier) => barrier.id))
    cards = cards.map((card) => open.has(card.id) === (card.place !== 'done') ? card
      : open.has(card.id) ? { ...card, place: card.attempts.length ? 'person' : 'waiting' } : { ...card, place: 'done', reason: undefined })
    scenes[scenes.length - 1] = { ...last, cards }
  }

  return { push, settle, scenes: scenes as readonly Scene[] }
}
