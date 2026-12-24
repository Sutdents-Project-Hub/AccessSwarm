import type { EffortNote, TaskResult } from './contracts'

/** A path this long is out of reach for many switch users, even though every step works. */
export const longPathStops = 100

/**
 * Key presses before and after the repairs. This is a reminder for a person and never decides whether a task passed.
 * When a task could not be finished before, only the steps that worked both times are compared.
 */
export function effortNotes(before: readonly TaskResult[], after: readonly TaskResult[]): EffortNote[] {
  return after.flatMap((result) => {
    const original = before.find((entry) => entry.taskId === result.taskId)
    if (!original?.effort || !result.effort) return []
    const comparable = original.pass && result.pass
    const shared = result.steps.flatMap((step, index) => step.pass && original.steps[index]?.pass ? [index] : [])
    const keys = (entry: TaskResult) => comparable ? entry.effort!.keys
      : shared.reduce((total, index) => total + (entry.steps[index].keys ?? 0), 0)
    const [was, now] = [keys(original), keys(result)]
    const notice = now - was >= 8 && now >= was * 1.5 ? 'increased' as const
      : result.effort.stops >= longPathStops ? 'long-path' as const : undefined
    return [{ taskId: result.taskId, before: original.effort, after: result.effort, comparable, ...(notice && { notice }) }]
  })
}
