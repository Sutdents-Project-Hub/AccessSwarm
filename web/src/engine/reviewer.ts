import type { BarrierKind, Inspection, PagePort, Source, Task, TaskResult, Verdict } from './contracts'
import { additionalAxeViolations } from './review-evidence'
import { collectBarriers, findingKey, issueKey, replay } from './explorer'
import { comparePresses, withPresses } from './presses'

export interface ReviewInput {
  patchId: string
  target: { kind: BarrierKind; selector: string; taskIds: readonly string[] }
  original: Source
  candidate: Source
  tasks: Task[]
}

export interface Review { verdict: Verdict; inspection: Inspection; results: TaskResult[] }

/** Tells whether the step that stopped each affected task now works, and how far the task gets. */
function targetProgress(input: ReviewInput, before: TaskResult[], after: TaskResult[]): string[] | undefined {
  const progress: string[] = []
  const advanced = input.target.taskIds.every((id) => {
    const old = before.find((row) => row.taskId === id)
    const next = after.find((row) => row.taskId === id)
    const task = input.tasks.find((row) => row.id === id)
    if (!old || !next || !task || next.steps.length !== task.steps.length) return false
    const index = old.steps.findIndex((step) => !step.pass)
    if (index < 0) return next.pass
    const step = old.steps[index]
    if (![step.trap?.selector, step.trigger, step.selector].includes(input.target.selector)) return false
    if (!next.steps.slice(0, index + 1).every((entry) => entry.pass && !entry.interrupted)) return false
    const stopped = next.steps.findIndex((entry) => !entry.pass)
    if (!next.pass && (stopped <= index || next.steps[stopped].interrupted)) return false
    progress.push(id + ' advanced from ' + index + ' to ' + (next.pass ? task.steps.length : stopped) + '/' + task.steps.length)
    return true
  })
  return advanced ? progress : undefined
}

/*
 * The Reviewer sees two versions of the page and the tasks, never the strategy or the Developer's reasons.
 * The target runs first. A repair that misses it is scanned, but the other tasks are not replayed for it.
 */
export async function review(port: PagePort, input: ReviewInput, baseline?: {
  inspection: Inspection; results: TaskResult[]
}): Promise<Review> {
  const original = baseline ?? {
    inspection: await port.inspect(input.original, true),
    results: await replay(port, input.original, input.tasks),
  }
  const target = findingKey(input.target)
  const affected = input.tasks.filter((task) => input.target.taskIds.includes(task.id))
  const targeted = await replay(port, input.candidate, affected)
  const known = (id: string) => original.results.find((result) => result.taskId === id)
  // A finished task can still have a finding about a key it did not need.
  for (const [index, task] of affected.entries()) if (targeted[index].pass) targeted[index] = await withPresses(port, input.candidate, task, targeted[index], known(task.id))
  const inspection = await port.inspect(input.candidate, true)
  const unresolved = (tasks: Task[], results: TaskResult[]) => collectBarriers(inspection, tasks, results).some((barrier) => barrier.id === target)
    || (input.target.kind === 'removed-focus-ring' && results.some((result) => result.hiddenFocus.includes(input.target.selector)))
  const complete = !!targetProgress(input, original.results, targeted) && !unresolved(affected, targeted)
  const results = complete ? [] : targeted
  if (complete) {
    for (const task of input.tasks) results.push(targeted.find((result) => result.taskId === task.id) ?? await port.runTask(input.candidate, task))
  }
  const progress = complete && !unresolved(input.tasks, results) ? targetProgress(input, original.results, results) : undefined

  const after = (id: string) => results.find((row) => row.taskId === id)
  const newViolations = additionalAxeViolations(original.inspection.issues, inspection.issues, input.original.html, input.candidate.html)
  const pressed = complete ? await comparePresses(port, input.tasks, input.target.taskIds,
    { source: input.original, results: original.results }, { source: input.candidate, results }) : { changed: [], repeated: [] }
  const brokenSteps = original.results.flatMap((result) => {
    const next = after(result.taskId)
    if (result.pass && !next?.pass) return [result.taskId]
    return result.steps.flatMap((step, index) => step.pass && !next?.steps[index]?.pass ? [step.selector] : [])
  })
  const hiddenIn = (entry: { inspection: Inspection; results: TaskResult[] }) => [...new Set([
    ...entry.inspection.issues.filter((issue) => issue.kind === 'removed-focus-ring').map((issue) => issue.selector),
    ...entry.results.flatMap((result) => result.hiddenFocus),
  ])]
  const oldHidden = hiddenIn(original)
  const hidden = hiddenIn({ inspection, results }).filter((selector) => !oldHidden.includes(selector))
  const untypable = (inspection.spaceBlocked ?? []).filter((selector) => !original.inspection.spaceBlocked?.includes(selector))
  // A chosen option that used to change colour has to stay recognisable.
  const flattened = original.results.flatMap((result) => result.steps.flatMap((step, index) => {
    const next = after(result.taskId)?.steps[index]
    return step.pass && step.restyled?.length && next?.pass && !next.restyled?.length ? [step.selector] : []
  }))
  const scriptErrors = (entry: { inspection: Inspection; results: TaskResult[] }) => [
    ...entry.inspection.uncertain ?? [], ...entry.results.flatMap((result) => result.manual ?? []),
  ].filter((check) => check.code === 'script-error').map((check) => check.description)
  const knownErrors = scriptErrors(original)
  const newErrors = scriptErrors({ inspection, results }).filter((message) => !knownErrors.includes(message))

  const checks: Verdict['checks'] = [{
    name: 'Target task or check', pass: !!progress && !pressed.repeated.length,
    detail: pressed.repeated.length ? 'One key press does more than one click would at ' + pressed.repeated.join(', ') + '.'
      : progress ? progress.join(', ') || 'The previously failing check now passes.'
      : 'The target check still fails at ' + input.target.selector + '.',
  }]
  const check = (name: string, problems: string[], ok: string, failed = '') =>
    checks.push({ name, pass: !problems.length, detail: problems.length ? failed + [...new Set(problems)].join(', ') : ok })
  check('No new axe violations', newViolations.map(issueKey), 'No new violations.')
  if (complete) check('Previously working steps', [...brokenSteps, ...pressed.changed], 'Every previously passing step still passes.')
  check('Visible focus', hidden, 'No focus indicator was lost.', 'Focus indicator missing at ')
  check('Text entry', untypable, 'Every text field still accepts a space.', 'The space key no longer types in ')
  if (complete) check('State styles', flattened, 'Chosen options still look different.', 'The visible state no longer changes at ')
  check('Page scripts', newErrors, 'No new script errors.')
  const failure = checks.find((entry) => !entry.pass)
  // These results become the starting point of the next repair, which has to know the keys that already work.
  if (!failure) for (const [index, task] of input.tasks.entries()) results[index] = await withPresses(port, input.candidate, task, results[index], known(task.id))
  return {
    inspection, results,
    verdict: { patchId: input.patchId, checks, pass: !failure, ...(failure && { reason: failure.detail }) },
  }
}
