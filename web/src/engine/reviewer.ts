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
  const affected = results.filter((result) => input.target.taskIds.includes(result.taskId))
  const hasTaskEvidence = affected.length === input.target.taskIds.length && affected.every((result) => result.pass)
  const newViolations = additionalAxeViolations(original.inspection.issues, inspection.issues, input.original.html, input.candidate.html)
  const brokenSteps = original.results.flatMap((result, taskIndex) => result.steps.flatMap((step, index) =>
    step.pass && !results[taskIndex]?.steps[index]?.pass ? [step.selector] : [],
  ))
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
      detail: !unresolved && hasTaskEvidence ? 'The previously failing check now passes.'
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
