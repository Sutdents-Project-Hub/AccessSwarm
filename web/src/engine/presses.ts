import type { PagePort, Press, PressBy, PressKey, Source, Step, StepResult, Task, TaskResult } from './contracts'

const keys: PressKey[] = ['enter', 'space']
const operates = (step: Step, result: StepResult) => ['enter', 'space', 'upload'].includes(step.action)
  && !result.textEntry && !result.trap && !result.interrupted && result.mousePass !== false
/** Pressing the key did not even start anything. */
export const silent = (press?: Press) => !!press && !press.pass && !press.clicks && !press.changes

/** Several tasks share their first steps, and one version of the page is asked about more than once in a run. */
const remembered = new WeakMap<PagePort, Map<string, Map<string, Press>>>()
function memory(port: PagePort, html: string): Map<string, Press> {
  const versions = remembered.get(port) ?? new Map<string, Map<string, Press>>()
  remembered.set(port, versions)
  const known = versions.get(html) ?? new Map<string, Press>()
  versions.set(html, known)
  return known
}
/** The mouse is measured on the first version only, so a repair can never move its own yardstick. */
const mouseKey = (steps: Step[]) => 'mouse ' + JSON.stringify(steps.map((step) => step.selector))
export const rememberMouse = (port: PagePort, steps: Step[], press: Press) => { memory(port, '').set(mouseKey(steps), press) }

const keyName = (by: PressBy, steps: Step[]) => by + ' ' + JSON.stringify(steps)

async function measure(port: PagePort, source: Source, steps: Step[], ways: PressBy[]): Promise<Partial<Record<PressBy, Press>>> {
  const place = (by: PressBy) => by === 'mouse' ? { known: memory(port, ''), key: mouseKey(steps) }
    : { known: memory(port, source.html), key: keyName(by, steps) }
  const read = (by: PressBy) => { const { known, key } = place(by); return known.get(key) }
  for (let missing = ways.filter((by) => !read(by)); missing.length;) {
    const presses = await port.pressOnce?.(source, steps, missing) ?? []
    if (!presses.length) break
    presses.forEach((press, index) => { const { known, key } = place(missing[index]); known.set(key, press) })
    missing = missing.slice(presses.length)
  }
  return Object.fromEntries(ways.map((by) => [by, read(by)]))
}

/**
 * Finds out which keys the page handles by itself, at the step that stopped the task. A repair may only add what is missing.
 * On a visitor's own page it also tries Space on whatever is announced as a button, because Enter alone finishes the task there.
 * `known` holds results of the version before. They still count when no key handler was added since.
 */
export async function withPresses(port: PagePort, source: Source, task: Task, result: TaskResult, known?: TaskResult): Promise<TaskResult> {
  if (!port.pressOnce) return result
  const stopped = result.steps.findIndex((step) => !step.pass)
  const at = stopped < 0 ? result.steps.length - 1 : stopped
  const [step, spec] = [result.steps[at], task.steps[at]]
  if (!step || !spec || !operates(spec, step)) return result
  const wanted = stopped >= 0 ? keys : source.mode === 'user' && step.announcedButton && spec.action === 'enter' ? keys.slice(1) : []
  if (!wanted.length) return result
  const before = known?.steps[at]
  const steps = task.steps.slice(0, at + 1)
  let presses = before?.presses
  if (presses && before?.pass === step.pass && before.keyHandlers === step.keyHandlers) {
    // The next review compares with this version, so it does not have to press the keys again.
    for (const key of keys) if (presses[key]) memory(port, source.html).set(keyName(key, steps), presses[key])
  } else presses = await measure(port, source, steps, wanted)
  return { ...result, steps: result.steps.map((entry, index) => index === at ? { ...entry, presses } : entry) }
}

/** Other controls to look at in one review, when a change added key handlers that they can hear. */
const otherControls = 8

interface Version { source: Source; results: TaskResult[] }
interface Differences {
  /** A key worked before and now does something else, for example the same thing twice. */
  changed: string[]
  /** A key that did nothing before now does more than one click would. */
  repeated: string[]
}

/**
 * Presses Enter and Space once on both versions of the page and compares what happened. It looks at the controls of the
 * repaired steps and at others that hear more key handlers than before. It does not know how the page was changed.
 */
export async function comparePresses(port: PagePort, tasks: Task[], targets: readonly string[], before: Version, after: Version): Promise<Differences> {
  const differences: Differences = { changed: [], repeated: [] }
  if (!port.pressOnce) return differences
  const again = async (source: Source, steps: Step[], by: PressBy) => (await port.pressOnce!(source, steps, [by])).at(0)
  const seen = new Set<string>()
  let others = 0
  for (const task of [...tasks].sort((left, right) => Number(targets.includes(right.id)) - Number(targets.includes(left.id)))) {
    const old = before.results.find((result) => result.taskId === task.id)
    const now = after.results.find((result) => result.taskId === task.id)
    const isTarget = targets.includes(task.id)
    const stopped = isTarget ? old?.steps.findIndex((step) => !step.pass) ?? -1 : -1
    const at = stopped < 0 ? task.steps.length - 1 : stopped
    const [was, is] = [old?.steps[at], now?.steps[at]]
    if (!was || !is || !operates(task.steps[at], was)) continue
    const steps = task.steps.slice(0, at + 1)
    const path = JSON.stringify(steps.map((step) => step.selector))
    if (seen.has(path)) continue
    if (!isTarget && ((is.keyHandlers ?? 0) <= (was.keyHandlers ?? 0) || others++ >= otherControls)) continue
    seen.add(path)
    const [first, next] = [await measure(port, before.source, steps, keys), await measure(port, after.source, steps, keys)]
    for (const key of keys) {
      const [once, press] = [first[key], next[key]]
      if (!once || !press) continue
      const place = is.selector + ' (' + key + ')'
      if (once.pass) {
        // A page with its own animation or clock never counts the same twice, so a higher count has to be repeatable.
        const more = press.changes > once.changes && (await again(before.source, steps, key))?.changes === once.changes
        if (!press.pass || press.clicks > once.clicks || more) differences.changed.push(place)
      } else if (press.pass || press.clicks > once.clicks || press.changes > once.changes) {
        const { mouse } = await measure(port, before.source, steps, ['mouse'])
        if (!mouse) continue
        const more = press.changes > mouse.changes + once.changes && (await again(before.source, steps, 'mouse'))?.changes === mouse.changes
        if (!press.pass || press.clicks > Math.max(1, mouse.clicks) || more) differences.repeated.push(place)
      }
    }
  }
  return differences
}
