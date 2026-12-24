import type { BarrierKind, Inspection, PagePort, Source, Task, TaskResult, Verdict } from './contracts'
import { additionalAxeViolations } from './review-evidence'
import { collectBarriers, findingKey, issueKey, replay } from './explorer'

export interface ReviewInput {
  patchId: string
  target: { kind: BarrierKind; selector: string; taskIds: readonly string[] }
  original: Source
  candidate: Source
  tasks: Task[]
}

export async function review(port: PagePort, input: ReviewInput, baseline?: {
  inspection: Inspection; results: TaskResult[]
}): Promise<{ verdict: Verdict; inspection: Inspection; results: TaskResult[] }> {
  const original = baseline ?? {
    inspection: await port.inspect(input.original, true),
    results: await replay(port, input.original, input.tasks),
  }
  const inspection = await port.inspect(input.candidate, true)
  const results = await replay(port, input.candidate, input.tasks)
  const target = findingKey(input.target)
  const unresolved = collectBarriers(inspection, input.tasks, results).some((barrier) => barrier.id === target)
    || (input.target.kind === 'removed-focus-ring' && results.some((result) => result.hiddenFocus.includes(input.target.selector)))
  const progress: string[] = []
  const hasTaskEvidence = input.target.taskIds.every((id) => {
    const before = original.results.find((row) => row.taskId === id)
    const after = results.find((row) => row.taskId === id)
    const task = input.tasks.find((row) => row.id === id)
    if (!before || !after || !task || after.steps.length !== task.steps.length) return false
    const index = before.steps.findIndex((step) => !step.pass)
    if (index < 0) return after.pass
    const step = before.steps[index]
    if ((step.trap?.selector ?? step.selector) !== input.target.selector) return false
    if (!after.steps.slice(0, index + 1).every((entry) => entry.pass && !entry.interrupted)) return false
    const next = after.steps.findIndex((entry) => !entry.pass)
    if (!after.pass && (next <= index || after.steps[next].interrupted)) return false
    progress.push(id + ' advanced from ' + index + ' to ' + (after.pass ? task.steps.length : next) + '/' + task.steps.length)
    return true
  })
  const newViolations = additionalAxeViolations(original.inspection.issues, inspection.issues, input.original.html, input.candidate.html)
  const brokenSteps = original.results.flatMap((result, taskIndex) => {
    const after = results[taskIndex]
    if (result.pass && !after?.pass) return [result.taskId]
    return result.steps.flatMap((step, index) => step.pass && !after?.steps[index]?.pass ? [step.selector] : [])
  })
  const oldHidden = new Set([
    ...original.inspection.issues.filter((issue) => issue.kind === 'removed-focus-ring').map((issue) => issue.selector),
    ...original.results.flatMap((result) => result.hiddenFocus),
  ])
  const hidden = [...new Set([
    ...inspection.issues.filter((issue) => issue.kind === 'removed-focus-ring').map((issue) => issue.selector),
    ...results.flatMap((result) => result.hiddenFocus),
  ])].filter((selector) => !oldHidden.has(selector))
  const checks: Verdict['checks'] = [
    {
      name: 'Target task or check',
      pass: !unresolved && hasTaskEvidence,
      detail: !unresolved && hasTaskEvidence ? progress.join(', ') || 'The previously failing check now passes.'
        : 'The target check still fails at ' + input.target.selector + '.',
    },
    {
      name: 'No new axe violations', pass: !newViolations.length,
      detail: newViolations.length ? newViolations.map(issueKey).join(', ') : 'No new violations.',
    },
    {
      name: 'Previously working steps', pass: !brokenSteps.length,
      detail: brokenSteps.length ? brokenSteps.join(', ') : 'Every previously passing step still passes.',
    },
    {
      name: 'Visible focus', pass: !hidden.length,
      detail: hidden.length ? 'Focus indicator missing at ' + hidden.join(', ') : 'No focus indicator was lost.',
    },
  ]
  const failure = checks.find((check) => !check.pass)
  return {
    inspection, results,
    verdict: { patchId: input.patchId, checks, pass: !failure, ...(failure && { reason: failure.detail }) },
  }
}
