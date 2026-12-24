import { useSyncExternalStore } from 'react'
import type { Outcome, Task } from '../../engine/contracts'
import type { Piece } from '../gather'
import type { PageSource } from '../preview/frame'
import { createDirector } from './director'
import { pack, unpack } from './pack'
import type { LiveCheck, LogEntry, Scene } from './types'

export const ownPageId = 'your-page'
export type Speed = 0.5 | 1 | 2

export interface PersonEdit { selector: string; text: string }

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
  edits: readonly PersonEdit[]
  /** True once the visitor agreed that this run may ask GPT. */
  askedModel: boolean
  /** The visitor asked for the result before the check was done. */
  hurried?: boolean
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

export function rememberPage(page: OwnPage) {
  tryStorage(() => {
    sessionStorage.removeItem(runKey)
    sessionStorage.setItem(pageKey, JSON.stringify(page))
  })
}
let ownPage: OwnPage | undefined
export function setOwnPage(page: OwnPage) {
  ownPage = page
  sessions.delete(ownPageId)
  rememberPage(page)
}
export function getOwnPage(): OwnPage | undefined {
  ownPage ??= tryStorage(() => JSON.parse(sessionStorage.getItem(pageKey) ?? 'null') as OwnPage | null) ?? undefined
  return ownPage
}
export function forgetPage() {
  stopRun(ownPageId)
  ownPage = undefined
  sessions.delete(ownPageId)
  tryStorage(() => {
    sessionStorage.removeItem(pageKey)
    sessionStorage.removeItem(runKey)
  })
  for (const listener of listeners) listener()
}

type Saved = Pick<RunSession, 'id' | 'title' | 'source' | 'log' | 'outcome' | 'startedAt' | 'elapsedMs' | 'approved' | 'edits' | 'askedModel'>

export function saveRun(id: string) {
  const session = sessions.get(id)
  if (id !== ownPageId || session?.status !== 'finished') return
  const { title, source, log, outcome, startedAt, elapsedMs, approved, edits, askedModel } = session
  const saved: Saved = { id, title, source, log, outcome, startedAt, elapsedMs, approved, edits, askedModel }
  tryStorage(() => sessionStorage.setItem(runKey, pack(saved)))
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
  const director = createDirector(saved.source.html)
  for (const entry of saved.log) director.push(entry)
  sessions.set(id, {
    ...saved, status: 'finished', scenes: director.scenes, index: director.scenes.length - 1, playing: false, skipping: false, speed: 1,
  })
  return true
}

export function stopRun(id: string) {
  controllers.get(id)?.abort()
}

/** Ends the check early and keeps what it has: the engine returns every repair accepted so far. */
export function finishRun(id: string) {
  publish(id, { hurried: true, skipping: true, playing: true })
  controllers.get(id)?.abort()
}

export async function startRun(request: RunRequest, previous?: RunSession): Promise<void> {
  const { id, title, source } = request
  controllers.get(id)?.abort()
  const controller = new AbortController()
  controllers.set(id, controller)
  const started = performance.now()
  const director = createDirector(source.html)
  const log: LogEntry[] = []
  const fresh: RunSession = {
    id, title, source, status: 'running', scenes: [], log, index: 0, playing: true, skipping: false, speed: 1,
    approved: false, edits: [], startedAt: Date.now(), askedModel: !!request.model,
  }
  if (!previous) sessions.set(id, fresh)
  publish(id, previous ? { status: 'running', live: undefined } : fresh)
  const mine = () => controllers.get(id) === controller
  const { execute } = await import('./execute')
  try {
    const outcome = await execute(request, {
      signal: controller.signal,
      note(entry) {
        log.push(entry)
        director.push(entry)
        if (mine() && !previous) publish(id, { scenes: [...director.scenes], log: [...log] })
      },
      live(check) { if (mine()) publish(id, { live: check }) },
      escape: () => stopRun(id),
    })
    if (!mine()) return
    // A stopped engine still returns what it had. It is shown only to a visitor who asked for it.
    if (controller.signal.aborted && !sessions.get(id)?.hurried) throw new Error('Stopped by the visitor.')
    publish(id, {
      status: 'finished', live: undefined, elapsedMs: Math.round(performance.now() - started),
      outcome: previous?.outcome ? await joinOutcomes(previous, outcome) : outcome,
      ...(previous && { log: [...previous.log, ...log] }),
    })
    saveRun(id)
  } catch (error) {
    if (!mine()) return
    publish(id, controller.signal.aborted
      ? { status: previous ? 'finished' : 'stopped', live: undefined }
      : { status: previous ? 'finished' : 'failed', live: undefined, failure: /stopped responding|did not yield|loop budget/.test(String(error)) ? 'stalled' : 'unknown' })
    if (previous && !controller.signal.aborted) throw error
  }
}

/** After a person adds words, the first run's starting point stays and the fresh check supplies the end. */
async function joinOutcomes(previous: RunSession, next: Outcome): Promise<Outcome> {
  const first = previous.outcome!
  const { unifiedDiff } = await import('../../engine/developer')
  return {
    ...next, diff: unifiedDiff(previous.source.html, next.html),
    before: first.before, beforeInspection: first.beforeInspection, events: [...first.events, ...next.events],
  }
}

const secondLookMs = 60_000

/** Writes the visitor's words into the page and checks the whole page again, once for all of them. */
export async function addDescriptions(session: RunSession, edits: readonly PersonEdit[], tasks?: Task[]): Promise<void> {
  if (!session.outcome) return
  const { describeImage } = await import('./execute')
  let { html } = session.outcome
  for (const edit of edits) {
    const next = describeImage(html, edit)
    if (next === html) throw new Error('The picture could not be found in the page.')
    html = next
  }
  const changed = new Set(edits.map((edit) => edit.selector))
  publish(session.id, { edits: [...session.edits.filter((entry) => !changed.has(entry.selector)), ...edits], approved: false })
  const current = sessions.get(session.id)!
  await startRun({ id: session.id, title: session.title, source: { ...session.source, html }, tasks, ...(!tasks && { timeBudgetMs: secondLookMs }) }, current)
}
