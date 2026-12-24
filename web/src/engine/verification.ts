import type { Inspection, ManualCheck, NavigationNotice, TaskResult, VerificationStatus } from './contracts'

export function manualChecksFor(inspection: Inspection, results: TaskResult[], navigation: NavigationNotice[] = []): ManualCheck[] {
  const checks: ManualCheck[] = (inspection.noEffect ?? []).map((selector) => ({
    selector,
    description: inspection.controls.find((control) => control.selector === selector)?.description ?? selector,
    reason: 'no-observed-effect',
  }))
  checks.push(...inspection.uncertain ?? [])
  for (const notice of navigation) checks.push({ ...notice, reason: 'interrupted' })
  for (const result of results) {
    for (const step of result.steps) {
      if (step.pass) continue
      if (step.mousePass === false && step === result.steps.find((entry) => !entry.pass)) checks.push({ selector: step.selector, description: 'The mouse action also failed. Confirm the workflow.', reason: 'uncertain' })
      if (step.interrupted) checks.push({ ...step.interrupted, reason: 'interrupted' })
    }
  }
  return [...new Map(checks.map((check) => [
    JSON.stringify([check.reason, check.selector ?? check.description]), check,
  ])).values()]
}

export function verificationStatusFor(manualChecks: ManualCheck[], failed: boolean, verified = true): VerificationStatus {
  if (manualChecks.length) return 'needs-manual-confirmation'
  if (failed) return 'failed'
  return verified ? 'passed' : 'not-verified'
}
