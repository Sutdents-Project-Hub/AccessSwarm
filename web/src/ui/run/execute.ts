import { parse } from 'parse5'
import { createBrowserPagePort, runSwarm } from '../../engine'
import type { Outcome } from '../../engine'
import { attributeEdit, findElement } from '../../engine/page/html'
import { nameRendered } from '../../engine/repair/keyboard'
import { proposeRepair } from '../model/client'
import { keepKeyboard } from './keys'
import { recordPort } from './recorder'
import type { RunRequest } from './store'
import type { LiveCheck, LogEntry, PersonEdit } from './types'

/** Runs the engine once in hidden frames and reports everything it does. */
export async function execute(request: RunRequest, hooks: {
  signal: AbortSignal; note: (entry: LogEntry) => void; live: (check: LiveCheck) => void; escape: () => void
}): Promise<Outcome> {
  const container = document.createElement('div')
  container.setAttribute('aria-hidden', 'true')
  container.className = 'engine-frames'
  document.body.append(container)
  const keyboard = keepKeyboard(container, () => { if (request.source.mode === 'user') hooks.escape() })
  try {
    return await runSwarm(recordPort(createBrowserPagePort(container), { note: hooks.note, live: hooks.live, settled: () => keyboard.restore() }), {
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

export function describeImage(html: string, { selector, text, pattern }: PersonEdit): string {
  const element = findElement(parse(html, { sourceCodeLocationInfo: true }), selector)
  if (element) return attributeEdit(element, { alt: text }, html)
  return pattern ? nameRendered(html, { selector: pattern, attribute: 'alt', value: text }) : html
}
