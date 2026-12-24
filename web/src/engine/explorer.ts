import type {
  Barrier, BarrierKind, Control, Inspection, Issue, PagePort, Source, Step, Task, TaskResult,
} from './contracts'

interface Finding {
  issue: Issue
  taskId?: string
}

const keyboardKinds: BarrierKind[] = [
  'click-only-upload', 'custom-select', 'focus-trap', 'unreachable-menu', 'drag-only-ordering',
  'removed-focus-ring', 'hover-menu', 'unreachable-control', 'failed-activation', 'failed-submit',
]

export const findingKey = ({ kind, selector }: Pick<Issue, 'kind' | 'selector'>) => kind + ' ' + selector

export function issueKey(issue: Issue): string {
  return (issue.rule ?? issue.kind) + ' ' + issue.selector
}

function taskFindings(inspection: Inspection, task: Task, result: TaskResult): Finding[] {
  return result.steps.flatMap((step, index) => {
    if (step.pass || step.interrupted || step.mousePass === false) return []
    const spec = task.steps[index]
    const control = inspection.controls.find((entry) => entry.selector === step.selector)
    // A failed step can make later controls in the same workflow legitimately unavailable.
    if (result.steps.slice(0, index).some((previous) => !previous.pass)) return []
    const next = task.steps[index + 1]?.success
    const choice = next?.kind === 'text' && next.selector === step.selector
    const kind = step.trap ? 'focus-trap'
      : control?.behaviorExcluded ? 'failed-activation'
      : step.action === 'upload' && control?.type !== 'file' ? 'click-only-upload'
      : step.action === 'escape' ? 'focus-trap'
      : step.action === 'arrow-up' && spec.success.kind === 'before' ? 'drag-only-ordering'
      : control?.role === 'combobox' || choice ? 'custom-select'
      : step.interaction ?? (control?.hover ? 'hover-menu'
      : spec.success.kind === 'attribute' && spec.success.name === 'aria-expanded' ? 'unreachable-menu'
      : spec.success.kind === 'submitted' ? 'failed-submit'
      : !step.reached ? 'unreachable-control' : 'failed-activation')
    const evidence = control?.behaviorExcluded ? 'The sandbox excluded a script or navigation used by this control.' : step.detail
    return [{ issue: { kind, selector: step.trap?.selector ?? step.selector, evidence,
      ...(step.trap && { trap: step.trap }), ...(step.dynamic && { dynamic: true }),
      description: step.trap ? inspection.controls.find((node) => node.selector === step.trap?.selector)?.description
        : spec.description ?? control?.description, wcag: [step.trap ? '2.1.2' : '2.1.1'] }, taskId: task.id }]
  })
}

export function collectBarriers(inspection: Inspection, tasks: Task[], results: TaskResult[]): Barrier[] {
  const findings: Finding[] = [
    ...inspection.issues.map((issue) => ({ issue })),
    ...results.flatMap((result) => (result.issues ?? []).map((issue) => ({ issue }))),
    ...results.flatMap((result, index) => taskFindings(inspection, tasks[index], result)),
  ]
  const barriers = new Map<string, Barrier>()
  for (const { issue, taskId } of findings) {
    const id = findingKey(issue)
    const previous = barriers.get(id)
    if (previous) {
      if (issue.trap) previous.trap = issue.trap
      if (taskId) previous.severity = 'blocks'
      if (taskId && !previous.taskIds.includes(taskId)) previous.taskIds.push(taskId)
      continue
    }
    const { kind, evidence, selector, wcag, description, hoverRepair, trap, dynamic } = issue
    const who: Barrier['who'] = keyboardKinds.includes(kind) ? ['keyboard']
      : kind === 'colour-only-status' ? ['colour-vision', 'low-vision']
      : ['very-small-text', 'low-contrast'].includes(kind) ? ['low-vision'] : ['screen-reader']
    barriers.set(id, {
      id, kind, selector, wcag, evidence, who, ...(trap && { trap }), ...(dynamic && { dynamic }), ...(description && { description }), ...(hoverRepair && { hoverRepair }),
      severity: taskId ? 'blocks' : kind === 'very-small-text' ? 'minor' : 'hinders',
      taskIds: taskId ? [taskId] : [],
    })
  }
  return [...barriers.values()]
}

function sample(type: string): string {
  const values: Record<string, string> = {
    email: 'review@example.invalid', url: 'https://example.invalid', date: '2026-12-24',
    time: '14:00', month: '2026-12', week: '2026-W52', 'datetime-local': '2026-12-24T14:00',
    number: '1', tel: '5550100', color: '#345678', range: '50', password: 'Example-123',
  }
  return values[type] ?? 'Accessibility sample'
}

function controlStep(control: Control): Step {
  const selector = control.selector
  if (control.draggableBefore) {
    return { selector, action: 'arrow-up', success: { kind: 'before', selector, other: control.draggableBefore } }
  }
  if (control.type === 'file') {
    const value = 'sample.txt'
    return { selector, action: 'upload', value, success: { kind: 'file', selector, equals: value } }
  }
  if (control.type === 'checkbox' || control.type === 'radio') {
    return { selector, action: 'space', success: { kind: 'activated', selector } }
  }
  if (control.tag === 'select') {
    const value = control.options.find((option) => option !== '') ?? control.options[0] ?? ''
    return { selector, action: 'select', value, success: { kind: 'value', selector, equals: value } }
  }
  if (control.readOnly) return control.scripted
    ? { selector, action: 'enter', success: { kind: 'activated', selector } }
    : { selector, action: 'focus', success: { kind: 'focus', selector } }
  if (control.tag === 'textarea' || (control.tag === 'input' && !['button', 'submit', 'reset', 'image', 'color', 'range'].includes(control.type))) {
    const value = sample(control.type)
    return { selector, action: 'type', value, success: { kind: 'value', selector, equals: value } }
  }
  if (control.type === 'submit' && control.form) {
    return { selector, action: 'enter', success: { kind: 'submitted', selector: control.form } }
  }
  if (['a', 'area', 'button', 'input', 'summary'].includes(control.tag) || control.role || control.scripted) {
    return { selector, action: 'enter', success: { kind: 'activated', selector } }
  }
  return { selector, action: 'focus', success: { kind: 'focus', selector } }
}

export function deriveTasks(inspection: Inspection): Task[] {
  const controls = inspection.controls.filter((control) => !control.disabled)
  const tasks: Task[] = []
  for (const [index, control] of controls.entries()) {
    const step = { ...controlStep(control), description: control.description }
    if (step.success.kind === 'submitted') continue
    tasks.push({ id: 'control-' + (index + 1), goal: 'Use ' + control.label, steps: [step], success: step.success })
  }
  for (const [index, selector] of inspection.forms.entries()) {
    const members = controls.filter((control) => control.form === selector)
    const submitters = members.filter((control) => control.type === 'submit' || control.type === 'image')
    const success = { kind: 'submitted', selector } as const
    for (const [buttonIndex, submitter] of submitters.entries()) {
      const steps = members.filter((control) => control.required && control !== submitter).map(controlStep)
      steps.push({ selector: submitter.selector, action: 'enter', description: submitter.description, success })
      tasks.push({ id: 'form-' + (index + 1) + '-' + (buttonIndex + 1), goal: 'Submit form with ' + submitter.label, steps, success })
    }
  }
  return tasks
}

export async function replay(port: PagePort, source: Source, tasks: Task[]): Promise<TaskResult[]> {
  const results: TaskResult[] = []
  // Typically one task per fixture. Keep imported documents from spawning unbounded frames.
  for (const task of tasks) results.push(await port.runTask(source, task))
  return results
}

const stateLimit = 8
const stateDepth = 2
const controlsPerState = 12

async function deriveEvidenceTasks(port: PagePort, source: Source, inspection: Inspection): Promise<Task[]> {
  const tasks = deriveTasks(inspection)
  if (!port.observeClick) return tasks
  const observed: Task[] = []
  const noEffect: { selector: string; state: string }[] = []
  const evidencedDelegation = new Set<string>()
  const effectsByControl = new Map<string, string>()
  const explored: NonNullable<Inspection['exploredStates']> = []
  const signatures = new Set<string>()
  type Work = { task: Task; setup: Step[]; controls: Control[] }
  const work: Work[] = tasks.map((task) => ({ task, setup: [], controls: inspection.controls }))
  for (const { task, setup, controls } of work) {
    const first = task.steps[0]
    if (task.steps.length > 1 || first.success.kind !== 'activated') {
      observed.push(setup.length ? { ...task, steps: [...setup, ...task.steps] } : task)
      continue
    }
    const { effects, controls: after, interrupted, hover } = await port.observeClick(source, first.selector, setup)
    if (interrupted) continue
    const control = controls.find((entry) => entry.selector === first.selector)
    const state = JSON.stringify(setup.map((step) => step.selector))
    if (!effects.length) {
      if (!control?.delegate) noEffect.push({ selector: first.selector, state })
      continue
    }
    if (hover && control) control.hover = true
    if (control?.delegate) evidencedDelegation.add(state + '\u001f' + control.delegate)
    const fingerprint = JSON.stringify(effects)
    // A text wrapper inside an already evidenced card does not create a separate action.
    if (control?.delegate && control.ancestors?.some((ancestor) => effectsByControl.get(state + '\u001f' + ancestor) === fingerprint)) continue
    effectsByControl.set(state + '\u001f' + first.selector, fingerprint)
    const file = effects.find((effect) => effect.startsWith('file:'))
    if (file) {
      const value = 'sample.txt'
      const success = { kind: 'file', selector: file.slice('file:'.length), equals: value } as const
      observed.push({ ...task, steps: [...setup, { ...first, action: 'upload', value, success }], success })
      continue
    }
    const success = { kind: 'effect', selector: first.selector, effects } as const
    const action = control?.role === 'checkbox' ? 'space' : first.action
    const steps = [...setup, { ...first, action, success }]
    observed.push({ ...task, steps, success })
    if (setup.length >= stateDepth || explored.length >= stateLimit) continue
    const previouslyVisible = new Set(controls.map((entry) => entry.selector))
    const revealed = after.filter((entry) => !previouslyVisible.has(entry.selector) && !entry.disabled)
    if (!revealed.length) continue
    const signature = revealed.map((entry) => entry.selector).sort().join('\u001f')
    if (signatures.has(signature)) continue
    signatures.add(signature)
    const stateId = 'state-' + (explored.length + 1)
    explored.push({ path: steps.map((step) => step.selector), description: control?.description ?? task.goal,
      revealed: revealed.map((entry) => entry.selector) })
    const limited = new Set(revealed.slice(0, controlsPerState).map((entry) => entry.selector))
    const nested = deriveTasks({ ...inspection, controls: after, forms: [...new Set(after.flatMap((entry) => entry.form ? [entry.form] : []))] })
      .filter((candidate) => limited.has(candidate.steps.at(-1)!.selector))
    for (const child of nested) {
      work.push({ task: { ...child, id: stateId + '-' + child.id }, setup: steps, controls: after })
    }
  }
  inspection.noEffect = [...new Set(noEffect
    .filter(({ selector, state }) => !evidencedDelegation.has(state + '\u001f' + selector))
    .map(({ selector }) => selector))]
  inspection.exploredStates = explored
  return observed
}

export async function explore(port: PagePort, source: Source, tasks: Task[] | undefined, extras = true) {
  const inspection = await port.inspect(source, extras)
  const actualTasks = tasks ?? (extras || source.mode === 'user'
    ? await deriveEvidenceTasks(port, source, inspection) : deriveTasks(inspection))
  const results = extras ? await replay(port, source, actualTasks) : []
  return { inspection, tasks: actualTasks, results, barriers: collectBarriers(inspection, extras ? actualTasks : [], results) }
}
