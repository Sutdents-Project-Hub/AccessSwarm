import type { PagePort, Source, Step, Task } from '../../engine/contracts'
import type { LiveCheck, LogEntry } from './types'

const stepLabel = (task: Task) => task.steps.at(-1)?.description ?? task.goal

/**
 * Wraps the engine's page port. Every call goes through unchanged. The wrapper only notes what
 * was asked and answered.
 */
export function recordPort(port: PagePort, options: {
  note: (entry: LogEntry) => void; live: (check: LiveCheck) => void; settled?: () => void
}): PagePort {
  const { note, live, settled } = options
  let total = 0
  let position = 0
  let clicks = 0
  let labels = new Map<string, string>()
  return {
    // Methods a later engine adds still reach the page.
    ...port,
    async inspect(source: Source, extras: boolean) {
      if (position > 0) total = position
      position = 0
      live({ call: 'inspect', label: '', position: 0, total })
      const inspection = await port.inspect(source, extras)
      settled?.()
      labels = new Map(inspection.controls.map((control) => [control.selector, control.description ?? control.label]))
      note({ type: 'probe', probe: { call: 'inspect', order: inspection.order } })
      return inspection
    },
    async runTask(source: Source, task: Task) {
      position++
      live({ call: 'task', label: stepLabel(task), position, total: Math.max(total, position) })
      const result = await port.runTask(source, task)
      settled?.()
      note({ type: 'probe', probe: { call: 'task', task, result } })
      return result
    },
    ...(port.observeClick && {
      async observeClick(source: Source, selector: string, setup?: Step[]) {
        clicks++
        const label = labels.get(selector) ?? selector
        live({ call: 'observe', label, position: clicks, total: Math.max(labels.size, clicks) })
        const seen = await port.observeClick!(source, selector, setup)
        settled?.()
        note({ type: 'probe', probe: { call: 'observe', label, effects: seen.effects.length } })
        return seen
      },
    }),
  }
}
