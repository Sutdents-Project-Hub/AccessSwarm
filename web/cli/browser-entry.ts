import {
  createBrowserPagePort, methodSchema, mountSandbox, predicateSchema, runSwarm, sourceSchema, taskSchema,
} from '../src/engine'
import type { Method, Predicate, Sandbox, Source, Task } from '../src/engine'
import { z } from 'zod'

const container = document.getElementById('preview')
const probes = document.getElementById('probes')
if (!container || !probes) throw new Error('Missing verification harness.')
const port = createBrowserPagePort(probes)
let frame: Sandbox | undefined

const harness = {
  async mount(source: Source) {
    frame?.close()
    frame = mountSandbox(container, sourceSchema.parse(source))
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
  async run(source: Source, tasks: Task[] | undefined, method: Method) {
    return runSwarm(port, { source: sourceSchema.parse(source), tasks: tasks && z.array(taskSchema).parse(tasks), method: methodSchema.parse(method) })
  },
}

declare global {
  interface Window {
    accessSwarmHarness: typeof harness
  }
}

window.accessSwarmHarness = harness
