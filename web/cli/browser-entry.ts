import {
  createBrowserPagePort, methodSchema, mountSandbox, predicateSchema, runSwarm, sourceSchema, taskSchema,
} from '../src/engine'
import type { Issue, ModelProposal, Method, Position, Predicate, Sandbox, Source, Task } from '../src/engine'
import { z } from 'zod'

const container = document.getElementById('preview')
const probes = document.getElementById('probes')
if (!container || !probes) throw new Error('Missing verification harness.')
const port = createBrowserPagePort(probes)
let frame: Sandbox | undefined

const harness = {
  async mount(source: Source) {
    frame?.close()
    frame = mountSandbox(container, sourceSchema.parse(source), { playbackOnly: true })
    await frame.ready
    return frame.request({ command: 'path' })
  },
  async inspect(source: Source, extras: boolean) {
    return port.inspect(sourceSchema.parse(source), z.boolean().parse(extras))
  },
  async path() { return (await frame?.request({ command: 'path' })) ?? [] },
  async begin(selector?: string) { return frame?.request({ command: 'begin', selector }) },
  interruption() { return frame?.navigation() },
  /** Where real focus is. Only focus inside the preview counts as being on the page. */
  async position(selector?: string): Promise<Position> {
    const away = { active: null, reached: false, segmented: false, textEntry: false, exitHint: false, stops: [], expected: false }
    if (!frame) return away
    try {
      const position = await frame.request({ command: 'position', selector })
      return document.activeElement === frame.frame ? position : { ...away, stops: position.stops, expected: position.expected }
    } catch (error) {
      if (frame.navigation()) return away
      throw error
    }
  },
  async check(predicate: Predicate, immediate = false) {
    try {
      return (await frame?.request({ command: 'check', predicate: predicateSchema.parse(predicate), immediate })) ?? false
    } catch (error) {
      if (frame?.navigation()) return false
      throw error
    }
  },
  async run(source: Source, tasks: Task[] | undefined, method: Method, options: { useModel?: boolean; stall?: TabStall; timeBudgetMs?: number } = {}) {
    const { stall } = options
    const model = options.useModel ? { consent: true as const, propose: (request: ModelProposal) => window.requestProposal(request) } : undefined
    // The CLI may observe a trusted-only Tab handler that synthetic events cannot trigger.
    const verified = !stall ? port : {
      ...port,
      async inspect(candidate: Source, extras: boolean) {
        const inspection = await port.inspect(candidate, extras)
        const found = candidate.html === source.html ? stall : await window.repeatTabWalk(candidate.html)
        const issue: Issue | undefined = found && {
          selector: found.selector, kind: 'focus-trap', wcag: ['2.1.2'], trap: { ...found, reason: 'cancelled' },
          evidence: 'Real Tab input left focus on the same control with further tab stops ahead.',
        }
        if (issue) inspection.issues.push(issue)
        return inspection
      },
    }
    return runSwarm(verified, { model, source: sourceSchema.parse(source), tasks: tasks && z.array(taskSchema).parse(tasks), method: methodSchema.parse(method),
      ...(options.timeBudgetMs && { timeBudgetMs: options.timeBudgetMs }) })
  },
}

export interface TabStall { selector: string; undisclosed?: boolean }

declare global {
  interface Window {
    repeatTabWalk(html: string): Promise<TabStall | undefined>
    requestProposal(request: ModelProposal): Promise<unknown>
    accessSwarmHarness: typeof harness
  }
}

window.accessSwarmHarness = harness
