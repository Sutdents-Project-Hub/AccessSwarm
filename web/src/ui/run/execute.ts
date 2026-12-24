import { parse } from 'parse5'
import { createBrowserPagePort, runSwarm } from '../../engine'
import type { Outcome, PagePort } from '../../engine'
import { attributeEdit, findElement } from '../../engine/page/html'
import { proposeRepair } from '../model/client'
import { keepKeyboard, withKeyReturn } from './keys'
import { recordPort } from './recorder'
import type { PersonEdit, RunRequest } from './store'
import type { LiveCheck, LogEntry } from './types'

/** Runs the engine once in hidden frames and reports everything it does. */
export async function execute(request: RunRequest, hooks: {
  signal: AbortSignal; note: (entry: LogEntry) => void; live: (check: LiveCheck) => void; escape: () => void
}): Promise<Outcome> {
  const container = document.createElement('div')
  container.setAttribute('aria-hidden', 'true')
  container.className = 'engine-frames'
  document.body.append(container)
  const keyboard = keepKeyboard(container, () => { if (request.source.mode === 'user') hooks.escape() })
  const base = createBrowserPagePort(container)
  const port: PagePort = {
    ...base,
    inspect: (source, extras) => base.inspect({ ...source, html: withKeyReturn(source.html) }, extras),
    runTask: (source, task) => base.runTask({ ...source, html: withKeyReturn(source.html) }, task),
    observeClick: base.observeClick
      && ((source, selector, setup) => base.observeClick!({ ...source, html: withKeyReturn(source.html) }, selector, setup)),
  }
  try {
    return await runSwarm(recordPort(port, { note: hooks.note, live: hooks.live, settled: () => keyboard.restore() }), {
      source: request.source, tasks: request.tasks, signal: hooks.signal,
      ...(request.timeBudgetMs && { timeBudgetMs: request.timeBudgetMs }),
      onEvent: (event) => hooks.note({ type: 'event', event }),
      ...(request.model && { model: { consent: true as const, propose: (proposal) => proposeRepair(proposal, hooks.signal) } }),
    })
  } finally {
    keyboard.release()
    container.remove()
  }
}

export function describeImage(html: string, { selector, text }: PersonEdit): string {
  const element = findElement(parse(html, { sourceCodeLocationInfo: true }), selector)
  return element ? attributeEdit(element, { alt: text }, html) : html
}
