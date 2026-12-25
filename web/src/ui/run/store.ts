import { useSyncExternalStore } from 'react'
import type { Barrier, Outcome, Task } from '../../engine/contracts'
import type { Piece } from '../gather'
import type { PageSource } from '../preview/frame'
import { createDirector, cutShort, isKeyboardKind } from './director'
import { pack, unpack } from './pack'
import type { LiveCheck, LogEntry, PersonEdit, Scene } from './types'

export const ownPageId = 'your-page'
export type Speed = 0.5 | 1 | 2

export interface RunSession {
  id: string
  title: string
  source: PageSource
  status: 'running' | 'finished' | 'stopped' | 'failed'
  failure?: 'stalled' | 'unknown'
  scenes: readonly Scene[]
  log: readonly LogEntry[]
  live?: LiveCheck
  outcome?: Outcome
  startedAt: number
  elapsedMs?: number
  index: number
  playing: boolean
  /** Set by Skip: while the check still runs, stay on its newest scene. */
  skipping: boolean
  speed: Speed
  approved: boolean
  /** Descriptions the visitor wrote. They stay when a check ends before it could use them. */
  edits: readonly PersonEdit[]
  /** True once the visitor agreed that this run may ask GPT. */
  askedModel: boolean
  /** The check ends early and keeps what it has, because the visitor asked for the result or left the screen. */
  hurried?: boolean
  /** Nothing runs behind the visitor's back: they went to another screen, or loaded the tab again. */
  halted?: 'left' | 'reloaded'
  /** A second look at a finished page. Its earlier result stays until the new one is there. */
  rechecking?: boolean
  /** What a reload loses because the browser has no room left: only the result, or the page and words too. */
  unsaved?: 'result' | 'everything'
}

export interface RunRequest {
  id: string
  title: string
  source: PageSource
  tasks?: Task[]
  model?: boolean
  /** Only for a second look at a page that was already checked. The engine has its own limit of five minutes. */
  timeBudgetMs?: number
}

const sessions = new Map<string, RunSession>()
const listeners = new Set<() => void>()
const controllers = new Map<string, AbortController>()
const pageKey = 'accessswarm.page'
const wordsKey = 'accessswarm.words'
const runKey = 'accessswarm.run'

function publish(id: string, change: Partial<RunSession>) {
  const session = sessions.get(id)
  if (!session) return
  sessions.set(id, { ...session, ...change })
  for (const listener of listeners) listener()
}

export function useRun(id: string): RunSession | undefined {
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }, () => sessions.get(id))
}

export const updateRun = (id: string, change: Partial<Pick<RunSession, 'index' | 'playing' | 'skipping' | 'speed' | 'approved'>>) => publish(id, change)

function tryStorage<T>(action: () => T): T | undefined {
  try { return action() } catch { return undefined }
}

/** `pieces` say which parts of the page came from the visitor's other files. */
export interface OwnPage { html: string; title: string; pieces?: Piece[] }

let ownPage: OwnPage | undefined
export function setOwnPage(page: OwnPage) {
  // The same page again keeps the words that were written for it.
  if (getOwnPage()?.html !== page.html) keepWords(ownPageId, [])
  ownPage = page
  sessions.delete(ownPageId)
  tryStorage(() => {
    sessionStorage.removeItem(runKey)
    sessionStorage.setItem(pageKey, JSON.stringify(page))
  })
}
export function getOwnPage(): OwnPage | undefined {
  ownPage ??= tryStorage(() => JSON.parse(sessionStorage.getItem(pageKey) ?? 'null') as OwnPage | null) ?? undefined
  return ownPage
}
export function forgetPage() {
  stopRun(ownPageId)
  ownPage = undefined
  sessions.delete(ownPageId)
  keepWords(ownPageId, [])
  tryStorage(() => {
    sessionStorage.removeItem(pageKey)
    sessionStorage.removeItem(runKey)
  })
  for (const listener of listeners) listener()
}

/** What people write cannot be worked out again, so it is stored on its own, before any check runs. */
const written = new Map<string, readonly PersonEdit[]>()
function keepWords(id: string, edits: readonly PersonEdit[]) {
  written.set(id, edits)
  if (id !== ownPageId) return
  tryStorage(() => {
    sessionStorage.removeItem(wordsKey)
    if (edits.length) sessionStorage.setItem(wordsKey, JSON.stringify(edits))
  })
}
function wordsFor(id: string): readonly PersonEdit[] {
  if (!written.has(id)) written.set(id, id === ownPageId && tryStorage(() => JSON.parse(sessionStorage.getItem(wordsKey) ?? 'null') as PersonEdit[] | null) || [])
  return written.get(id)!
}

type Saved = Pick<RunSession, 'id' | 'title' | 'source' | 'log' | 'outcome' | 'startedAt' | 'elapsedMs' | 'approved' | 'edits' | 'askedModel'>

export function saveRun(id: string) {
  const session = sessions.get(id)
  if (id !== ownPageId || session?.status !== 'finished') return
  const { title, source, log, outcome, startedAt, elapsedMs, approved, edits, askedModel } = session
  const saved: Saved = { id, title, source, log, outcome, startedAt, elapsedMs, approved, edits, askedModel }
  const stored = tryStorage(() => {
    // An older result would come back without the newest words, so it has to make room first.
    sessionStorage.removeItem(runKey)
    sessionStorage.setItem(runKey, pack(saved))
    return true
  })
  const apart = tryStorage(() => sessionStorage.getItem(pageKey) !== null && (!edits.length || sessionStorage.getItem(wordsKey) !== null))
  publish(id, { unsaved: stored ? undefined : apart ? 'result' : 'everything' })
}

/** Brings back a finished run of the visitor's own page after a reload in the same tab. */
export function restoreRun(id: string): boolean {
  if (sessions.has(id)) return true
  if (id !== ownPageId) return false
  const saved = tryStorage(() => {
    const text = sessionStorage.getItem(runKey)
    return text ? unpack(text) as Saved : undefined
  })
  if (!saved?.outcome) return false
  ownPage ??= getOwnPage() ?? { html: saved.source.html, title: saved.title }
  const director = createDirector(saved.source.html)
  for (const entry of saved.log) director.push(entry)
  director.settle(saved.outcome.remaining)
  if (!wordsFor(id).length) written.set(id, saved.edits)
  sessions.set(id, {
    ...saved, edits: wordsFor(id), status: 'finished', scenes: director.scenes, index: director.scenes.length - 1, playing: false, skipping: false, speed: 1,
  })
  publish(id, {})
  return true
}

const blank = ({ id, title, source, model }: RunRequest): RunSession => ({
  id, title, source, status: 'running', scenes: [], log: [], index: 0, playing: true, skipping: false, speed: 1,
  approved: false, edits: wordsFor(id), startedAt: Date.now(), askedModel: !!model,
})

/** The visitor's page is still here, but its check is not. It runs again only when they ask for it. */
export function holdRun(request: RunRequest) {
  sessions.set(request.id, { ...blank(request), status: 'stopped', halted: 'reloaded' })
  publish(request.id, {})
}

export function stopRun(id: string) {
  controllers.get(id)?.abort()
}

/** Ends the check early and keeps what it has: the engine returns every repair accepted so far. */
export function finishRun(id: string) {
  publish(id, { hurried: true, skipping: true, playing: true })
  controllers.get(id)?.abort()
}

/** The visitor went to another screen. A check moves the browser's focus, so it must not go on without them. */
export function leaveRun(id: string) {
  const session = sessions.get(id)
  if (session?.status !== 'running') return
  // A second look has nothing of its own to show yet. The first result and the words are still there.
  if (session.rechecking) { stopRun(id); return }
  publish(id, { halted: 'left' })
  finishRun(id)
}

/** For links that promise a new run. Only a complete check is worth showing again instead. */
export function clearUnfinished(id: string) {
  const session = sessions.get(id)
  if (!session || session.status === 'finished' && !session.outcome?.stopped) return
  stopRun(id)
  sessions.delete(id)
}

export async function startRun(request: RunRequest): Promise<void> {
  const { id } = request
  if (!await check(request)) return
  const session = sessions.get(id)
  if (!session?.outcome || session.hurried) return
  // Words from an earlier check go back into the page.
  const waiting = new Set(session.outcome.remaining.filter((barrier) => barrier.kind === 'missing-alt').map((barrier) => barrier.selector))
  const edits = session.edits.filter((edit) => waiting.has(edit.selector))
  if (edits.length) await addDescriptions(session, edits, request.tasks).catch(() => {})
}

type Words = Extract<LogEntry, { type: 'words' }>

/** Returns true when there is a new result. A second look that ends early leaves the earlier one in place. */
async function check(request: RunRequest, second?: { previous: RunSession; words: Words }): Promise<boolean> {
  const { id } = request
  const previous = second?.previous
  controllers.get(id)?.abort()
  const controller = new AbortController()
  controllers.set(id, controller)
  const started = performance.now()
  const director = createDirector((previous ?? request).source.html)
  const log: LogEntry[] = []
  const note = (entry: LogEntry) => { log.push(entry); director.push(entry) }
  if (second) for (const entry of [...second.previous.log, second.words]) note(entry)
  else sessions.set(id, blank(request))
  publish(id, second ? { status: 'running', rechecking: true, hurried: false, halted: undefined, live: undefined } : {})
  const mine = () => controllers.get(id) === controller
  try {
    const { execute } = await import('./execute')
    const found = await execute(request, {
      signal: controller.signal,
      note(entry) {
        note(entry)
        if (mine() && !previous) publish(id, { scenes: [...director.scenes], log: [...log] })
      },
      live(progress) { if (mine()) publish(id, { live: progress }) },
      escape: () => stopRun(id),
    })
    // A stopped engine still returns what it had. It is shown only to a visitor who asked for it.
    if (controller.signal.aborted && !sessions.get(id)?.hurried) throw new Error('Stopped by the visitor.')
    const outcome = previous?.outcome ? await joinOutcomes(previous.source.html, previous.outcome, found) : found
    if (!mine()) return false
    director.settle(outcome.remaining)
    const { index = 0, scenes = [] } = sessions.get(id) ?? {}
    publish(id, {
      status: 'finished', rechecking: false, live: undefined, elapsedMs: (previous?.elapsedMs ?? 0) + Math.round(performance.now() - started),
      outcome, scenes: [...director.scenes], log,
      // Whoever had seen the end sees the new end.
      ...(previous && index >= scenes.length - 1 && { index: director.scenes.length - 1, playing: false }),
    })
    saveRun(id)
    return true
  } catch (error) {
    if (!mine()) return false
    const change: Partial<RunSession> = previous ? { status: 'finished', rechecking: false }
      : controller.signal.aborted ? { status: 'stopped' }
        : { status: 'failed', failure: /stopped responding|did not yield|loop budget/.test(String(error)) ? 'stalled' : 'unknown' }
    publish(id, { ...change, live: undefined })
    return false
  }
}

/** After a person adds words, the first run's starting point stays and the fresh check supplies the end. */
export async function joinOutcomes(html: string, first: Outcome, next: Outcome): Promise<Outcome> {
  const { unifiedDiff } = await import('../../engine/developer')
  const seen = new Set(next.remaining.map((barrier) => barrier.id))
  const worked = new Set(next.after.flatMap((result) => result.steps.filter((step) => step.pass).map((step) => step.selector)))
  // A second look has less time. What it did not get to again is still in the way.
  // The second look starts from the repaired page, so it cannot know what a person still has to confirm about those repairs.
  const known = new Set(next.manualChecks.map((check) => check.code + ' ' + check.selector + ' ' + check.description))
  const unconfirmed = first.manualChecks.filter((check) => (check.code === 'model-words' || check.code === 'direct-reorder')
    && !known.has(check.code + ' ' + check.selector + ' ' + check.description))
  const untouched = (barrier: Barrier) => isKeyboardKind(barrier.kind) && !seen.has(barrier.id) && !worked.has(barrier.selector)
  return {
    ...next, diff: unifiedDiff(html, next.html),
    before: first.before, beforeInspection: first.beforeInspection, events: [...first.events, ...next.events],
    remaining: cutShort(next.beforeInspection) ? [...next.remaining, ...first.remaining.filter(untouched)] : next.remaining,
    manualChecks: [...next.manualChecks, ...unconfirmed],
    ...(unconfirmed.length && next.verificationStatus === 'passed' && { verificationStatus: 'needs-manual-confirmation' as const }),
  }
}

const secondLookMs = 60_000

/**
 * Writes the visitor's words into the page and checks the whole page again, once for all of them.
 * Returns false when that check ended early. The words are kept for the next try.
 */
export async function addDescriptions(session: RunSession, edits: readonly PersonEdit[], tasks?: Task[]): Promise<boolean> {
  if (!session.outcome) return false
  const { id, title, source } = session
  const { describeImage } = await import('./execute')
  let { html } = session.outcome
  for (const edit of edits) {
    const next = describeImage(html, edit)
    if (next === html) throw new Error('The picture could not be found in the page.')
    html = next
  }
  const changed = new Set(edits.map((edit) => edit.selector))
  keepWords(id, [...wordsFor(id).filter((entry) => !changed.has(entry.selector)), ...edits])
  publish(id, { edits: wordsFor(id), approved: false })
  return check({ id, title, source: { ...source, html }, tasks, ...(!tasks && { timeBudgetMs: secondLookMs }) },
    { previous: sessions.get(id)!, words: { type: 'words', edits, html } })
}
