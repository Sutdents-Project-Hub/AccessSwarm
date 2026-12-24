import {
  createBrowserPagePort, methodSchema, mountSandbox, predicateSchema, runSwarm, sourceSchema, taskSchema,
} from '../src/engine'
import type { ModelProposal, Method, Predicate, Sandbox, Source, Task } from '../src/engine'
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
  async check(predicate: Predicate) {
    try {
      return (await frame?.request({ command: 'check', predicate: predicateSchema.parse(predicate) })) ?? false
    } catch (error) {
      if (frame?.navigation()) return false
      throw error
    }
  },
  async run(source: Source, tasks: Task[] | undefined, method: Method, useModel = false, stall?: string) {
    const model = useModel ? { consent: true as const, propose: (request: ModelProposal) => window.requestProposal(request) } : undefined
    // The CLI may observe a trusted-only Tab handler that synthetic events cannot trigger.
    const verified = !stall ? port : {
      ...port,
      async inspect(candidate: Source, extras: boolean) {
        const inspection = await port.inspect(candidate, extras)
        const selector = candidate.html === source.html ? stall : await window.repeatTabWalk(candidate.html)
        if (selector) inspection.issues.push({
          selector, kind: 'focus-trap', wcag: ['2.1.2'], trap: { selector, reason: 'cancelled' },
          evidence: 'Real Tab input left focus on the same control with further tab stops ahead.',
        })
        return inspection
      },
    }
    return runSwarm(verified, { model, source: sourceSchema.parse(source), tasks: tasks && z.array(taskSchema).parse(tasks), method: methodSchema.parse(method) })
  },
}

declare global {
  interface Window {
    repeatTabWalk(html: string): Promise<string | undefined>
    requestProposal(request: ModelProposal): Promise<unknown>
    accessSwarmHarness: typeof harness
  }
}

window.accessSwarmHarness = harness
