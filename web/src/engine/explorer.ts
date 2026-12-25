import type {
  Barrier, BarrierKind, Control, Inspection, Issue, ManualCheck, PagePort, Source, Step, StepResult, Task, TaskResult,
} from './contracts'
import { RunStopped } from './budget'
import { commonEffects } from './effect-match'
import { hasPageScript, sourceChecks } from './page/html'
import { rememberMouse, silent, withPresses } from './presses'

interface Finding {
  issue: Issue
  taskId?: string
  /** The task can be finished, so the finding does not block it. */
  finished?: boolean
}

const keyboardKinds: BarrierKind[] = [
  'click-only-upload', 'custom-select', 'focus-trap', 'unreachable-menu', 'drag-only-ordering',
  'removed-focus-ring', 'hover-menu', 'unreachable-control', 'failed-activation', 'failed-submit',
]

export const findingKey = ({ kind, selector }: Pick<Issue, 'kind' | 'selector'>) => kind + ' ' + selector

export function issueKey(issue: Issue): string {
  return (issue.rule ?? issue.kind) + ' ' + issue.selector
}

const pressed = ({ presses }: StepResult) => (['enter', 'space'] as const).filter((key) => presses?.[key]?.pass)

function taskFindings(inspection: Inspection, task: Task, result: TaskResult): Finding[] {
  const last = result.steps.at(-1)
  if (result.pass && last?.announcedButton && silent(last.presses?.space)) {
    return [{ taskId: task.id, finished: true, issue: { kind: 'failed-activation', selector: last.selector, handledKeys: ['enter'], wcag: ['2.1.1'],
      evidence: 'It is announced as a button, but the space key does nothing.', ...(last.pattern && { pattern: last.pattern }), ...(last.dynamic && { dynamic: true }),
      description: task.steps.at(-1)?.description } }]
  }
  return result.steps.flatMap((step, index) => {
    if (step.pass || step.interrupted || step.mousePass === false) return []
    const spec = task.steps[index]
    const control = inspection.controls.find((entry) => entry.selector === step.selector)
    // A failed step can make later controls in the same workflow legitimately unavailable.
    if (result.steps.slice(0, index).some((previous) => !previous.pass)) return []
    const next = task.steps[index + 1]?.success
    const choice = next?.kind === 'text' && next.selector === step.selector
    const revealed = !step.trap && !step.reached && step.trigger
    const kind = step.trap ? 'focus-trap'
      : control?.behaviorExcluded ? 'failed-activation'
      : revealed ? 'hover-menu'
      : step.action === 'upload' && (control?.type !== 'file' || control.labelFor) ? 'click-only-upload'
      : step.action === 'escape' ? 'focus-trap'
      : step.action === 'arrow-up' && spec.success.kind === 'before' ? 'drag-only-ordering'
      : control?.role === 'combobox' || choice ? 'custom-select'
      : step.interaction ?? (spec.hover ? 'hover-menu'
      : spec.success.kind === 'attribute' && spec.success.name === 'aria-expanded' ? 'unreachable-menu'
      : spec.success.kind === 'submitted' ? 'failed-submit'
      : !step.reached ? 'unreachable-control' : 'failed-activation')
    const evidence = control?.behaviorExcluded ? 'The sandbox excluded a script or navigation used by this control.' : step.detail
    return [{ issue: { kind, selector: step.trap?.selector ?? (revealed || step.selector), evidence,
      ...(step.trap && { trap: step.trap }), ...(step.dynamic && { dynamic: true }),
      ...(step.pattern && !step.trap && !revealed && { pattern: step.pattern }), ...(step.textEntry && !step.trap && { textEntry: true }),
      ...(step.presses && { handledKeys: pressed(step) }),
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
  for (const { issue, taskId, finished } of findings) {
    const id = findingKey(issue)
    const previous = barriers.get(id)
    if (previous) {
      if (issue.trap) previous.trap = issue.trap
      previous.hoverRepair ??= issue.hoverRepair
      previous.nearbyText ??= issue.nearbyText
      previous.contrast ??= issue.contrast
      previous.handledKeys ??= issue.handledKeys
      if (taskId && !finished) previous.severity = 'blocks'
      if (taskId && !previous.taskIds.includes(taskId)) previous.taskIds.push(taskId)
      continue
    }
    const { kind, evidence, selector, wcag, description, hoverRepair, trap, dynamic, nearbyText, contrast, pattern, hint, textEntry, handledKeys } = issue
    const who: Barrier['who'] = keyboardKinds.includes(kind) ? ['keyboard']
      : kind === 'colour-only-status' ? ['colour-vision', 'low-vision']
      : ['very-small-text', 'low-contrast'].includes(kind) ? ['low-vision'] : ['screen-reader']
    barriers.set(id, {
      id, kind, selector, wcag, evidence, who, ...(trap && { trap }), ...(dynamic && { dynamic }), ...(description && { description }), ...(hoverRepair && { hoverRepair }),
      ...(nearbyText && { nearbyText }), ...(contrast && { contrast }), ...(pattern && { pattern }), ...(hint && { hint }), ...(textEntry && { textEntry }), ...(handledKeys && { handledKeys }),
      severity: taskId && !finished ? 'blocks' : kind === 'very-small-text' ? 'minor' : 'hinders',
      taskIds: taskId ? [taskId] : [],
    })
  }
  return [...barriers.values()]
}

/** The simplest text for a plain `pattern`, such as `[A-Z]{2}\\d{6}`. Anything more complex is left alone. */
function matching(pattern: string): string | undefined {
  let result = ''
  for (let rest = pattern.replace(/^\^|\$$/g, ''); rest;) {
    const part = /^(\\[dw]|\\[^a-zA-Z]|\[[^\]^]+\]|[^\\[\](){}|*+?^$])(?:\{(\d+)(?:,\d*)?\}|([+*?]))?/.exec(rest)
    if (!part) return
    const [whole, token, times, sign] = part
    const one = token === '\\d' ? '1' : token === '\\w' || token === '.' ? 'a' : token.startsWith('\\') || token.startsWith('[') ? token[1] : token
    result += (token.startsWith('[\\') ? token[2] === 'd' ? '1' : 'a' : one).repeat(times === undefined ? Number(sign !== '*' && sign !== '?') : Number(times))
    rest = rest.slice(whole.length)
  }
  try { return new RegExp('^(?:' + pattern + ')$', 'u').test(result) ? result : undefined } catch { return }
}
const namedText: [RegExp, string][] = [[/e-?mail|電子郵件|电子邮件|信箱|邮箱/i, 'review@example.invalid'], [/phone|mobile|\btel\b|電話|电话|手機|手机/i, '5550100']]

/** An answer the field accepts. Longer text than `maxlength` could never be typed. */
function sample(control: Control): string {
  const values: Record<string, string> = {
    email: 'review@example.invalid', url: 'https://example.invalid', date: '2026-12-24',
    time: '14:00', month: '2026-12', week: '2026-W52', 'datetime-local': '2026-12-24T14:00',
    number: '1', tel: '5550100', password: 'Example-123',
  }
  const { min, max } = control
  const named = control.type === 'text' ? namedText.find(([words]) => words.test(control.label))?.[1] : undefined
  let value = (control.accepts && matching(control.accepts)) || (control.numeric ? '1234567890' : values[control.type] ?? named ?? 'Accessibility sample')
  if (control.type === 'number') {
    if (min && Number(value) < Number(min)) value = min
    if (max && Number(value) > Number(max)) value = max
  } else if (['date', 'time', 'month', 'week', 'datetime-local'].includes(control.type)) {
    // These formats sort as text.
    if (min && value < min) value = min
    if (max && value > max) value = max
  }
  return control.maxLength === undefined ? value : value.slice(0, control.maxLength)
}

/** Other roles, such as a tab panel or a scrolling region, take focus but have nothing to press. */
const widgetRoles = new Set(['button', 'link', 'checkbox', 'switch', 'radio', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
  'option', 'tab', 'combobox', 'treeitem', 'gridcell'])

function controlStep(control: Control): Step {
  const selector = control.selector
  if (control.draggableBefore) {
    return { selector, action: 'arrow-up', success: { kind: 'before', selector, other: control.draggableBefore } }
  }
  const field = control.labelFor ?? selector
  if (control.type === 'file') {
    const value = 'sample.txt'
    return { selector, action: 'upload', value, success: { kind: 'file', selector: field, equals: value } }
  }
  if (control.type === 'checkbox' || control.type === 'radio') {
    return { selector, action: 'space', success: { kind: 'activated', selector: field } }
  }
  if (control.tag === 'select') {
    const value = control.options.find((option) => option !== '') ?? control.options[0] ?? ''
    return { selector, action: 'select', value, success: { kind: 'value', selector, equals: value } }
  }
  if (control.readOnly) return control.scripted
    ? { selector, action: 'enter', success: { kind: 'activated', selector } }
    : { selector, action: 'focus', success: { kind: 'focus', selector } }
  if (['color', 'range'].includes(control.type)) return { selector, action: 'focus', success: { kind: 'focus', selector } }
  if (control.textEntry || (control.tag === 'input' && !['button', 'submit', 'reset', 'image'].includes(control.type))) {
    const value = sample(control)
    if (!value) return { selector, action: 'focus', success: { kind: 'focus', selector } }
    return { selector, action: 'type', value, success: { kind: 'value', selector, equals: value } }
  }
  if (control.type === 'submit' && control.form) {
    return { selector, action: 'enter', success: { kind: 'submitted', selector: control.form } }
  }
  if (['a', 'area', 'button', 'input', 'summary'].includes(control.tag) || widgetRoles.has(control.role) || control.scripted) {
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
    const id = 'control-' + (index + 1)
    tasks.push({ id, goal: 'Use ' + control.label, steps: [step], success: step.success })
    if (control.opensOnClick && step.action === 'type') {
      const success = { kind: 'activated', selector: control.selector } as const
      tasks.push({ id: id + '-open', goal: 'Open ' + control.label, success,
        steps: [{ selector: control.selector, action: 'enter', description: control.description, success }] })
    }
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
const candidateLimit = 40
/** Buttons that are pressed once more with the fields in front of them filled in. */
const submissionLimit = 4
/** Exploring may use this share of the time budget, so that repairs and their review still get a turn. */
const observationShare = 0.4
const replayShare = 0.6

const count = (number: number, noun: string) => number + ' ' + noun + (number === 1 ? '' : 's')
const uncertain = (code: NonNullable<ManualCheck['code']>, description: string, selector?: string): ManualCheck =>
  ({ reason: 'uncertain', code, description, ...(selector && { selector }) })

/** Real controls first, then elements that look clickable, then plain text below a shared click handler. */
function rank(control: Control | undefined): number {
  if (!control?.delegate) return 0
  return control.pointer ? 1 : 2
}

function selectCandidates(tasks: Task[], controls: Control[]): { kept: Task[]; omitted: number } {
  const observed = tasks.filter((task) => task.steps.length === 1 && task.steps[0].success.kind === 'activated')
  if (observed.length <= candidateLimit) return { kept: tasks, omitted: 0 }
  const bySelector = new Map(controls.map((control) => [control.selector, control]))
  const allowed = new Set(observed.map((task, index) => ({ task, index, rank: rank(bySelector.get(task.steps[0].selector)) }))
    .sort((left, right) => left.rank - right.rank || left.index - right.index).slice(0, candidateLimit).map(({ task }) => task))
  return { kept: tasks.filter((task) => !observed.includes(task) || allowed.has(task)), omitted: observed.length - allowed.size }
}

/** A native control that the page keeps out of the Tab order. Often something else on the page does the same. */
const waits = (control: Control | undefined) => !!control && !control.native && (control.tag === 'button' || (control.tag === 'a' && !!control.href))

async function deriveEvidenceTasks(port: PagePort, source: Source, inspection: Inspection, used: () => number): Promise<Task[]> {
  const derived = deriveTasks(inspection)
  if (!port.observeClick) return derived
  const observe = port.observeClick.bind(port)
  const { kept: tasks, omitted } = selectCandidates(derived, inspection.controls)
  const observed: Task[] = []
  const noEffect = new Map<string, string>()
  /** Containers that listen for clicks and hold a control that reacted. Clicking the space between those controls says nothing. */
  const working = new Set<string>()
  const effectsByControl = new Map<string, string>()
  const explored: NonNullable<Inspection['exploredStates']> = []
  const signatures = new Set<string>()
  const manual = [...inspection.uncertain ?? []]
  /** What a click on the shared container itself does, per state. The same result means no separate control. */
  const containers = new Map<string, string>()
  const quietLookalikes = new Map<string, number>()
  let unexplored = 0
  let skippedControls = 0
  /** `depth` counts the screens opened so far. Filling in a form takes several steps but opens only one. */
  type Work = { task: Task; setup: Step[]; controls: Control[]; depth: number }
  // The picture of a card is often a second link to where its title goes. Such controls come last, when it is known what the others do.
  const waiting = new Set(inspection.controls.filter(waits).map(({ selector }) => selector))
  const work: Work[] = tasks.map((task) => ({ task, setup: [], controls: inspection.controls, depth: 0 }))
    .sort((left, right) => Number(waiting.has(left.task.steps[0].selector)) - Number(waiting.has(right.task.steps[0].selector)))
  const submissions: (Work & { answered: boolean })[] = []
  /** Comes back to a control later, if there are empty fields in front of it. `answered` means it already did something. */
  function askAgain(item: Work, answered: boolean) {
    const control = item.controls.find((entry) => entry.selector === item.task.steps.at(-1)!.selector)
    if (control?.before && item.depth < stateDepth && submissions.length < submissionLimit) submissions.push({ ...item, answered })
  }
  /** What native controls do in an opened part of the page. A mouse-only × beside a Close button that does the same needs no repair. */
  const nativeResults = new Set<string>()
  async function container(delegate: string, setup: Step[], state: string): Promise<string> {
    const key = state + '\u001f' + delegate
    const known = containers.get(key)
    if (known !== undefined) return known
    const { effects, interrupted } = await observe(source, delegate, setup)
    const fingerprint = interrupted || !effects.length ? '' : JSON.stringify(effects)
    containers.set(key, fingerprint)
    if (fingerprint && delegate === 'html' && !setup.length) {
      manual.push(uncertain('unsupported-event', 'The page reacts to a click anywhere. Check that a key does the same.'))
    }
    return fingerprint
  }
  async function probe(item: Work): Promise<void> {
    const { task, setup, controls, depth } = item
    const first = task.steps[0]
    if (task.steps.length > 1 || first.success.kind !== 'activated') {
      observed.push(setup.length ? { ...task, steps: [...setup, ...task.steps] } : task)
      if (task.success.kind === 'submitted') askAgain(item, true)
      return
    }
    const control = controls.find((entry) => entry.selector === first.selector)
    const state = JSON.stringify(setup.map((step) => step.selector))
    const lookalike = control?.lookalike && state + '\u001f' + control.delegate + '\u001f' + control.lookalike
    if (lookalike && (quietLookalikes.get(lookalike) ?? 0) >= 2) return
    const { effects, controls: after, interrupted, hover, textOnly, manual: problems, press } = await observe(source, first.selector, setup)
    if (interrupted) return
    if (press) rememberMouse(port, [...setup, first], press)
    if (!control?.delegate || effects.length) manual.push(...problems ?? [])
    const fingerprint = JSON.stringify(effects)
    const opening = task.id.endsWith('-open') && control?.opensOnClick
    if (!effects.length || (control?.delegate && await container(control.delegate, setup, state) === fingerprint)) {
      if (lookalike) quietLookalikes.set(lookalike, (quietLookalikes.get(lookalike) ?? 0) + 1)
      else if (control && (control.chosen || textOnly)) {
        // Reaching it is all there is to check.
        const success = control.type === 'radio' ? { kind: 'checked', selector: control.labelFor ?? control.selector, equals: true } as const
          : { kind: 'focus', selector: control.selector } as const
        observed.push({ ...task, steps: [...setup, { ...first, action: control.type === 'radio' ? first.action : 'focus', success }], success })
      } else if (!control?.delegate && !opening) {
        noEffect.set(first.selector, control?.description ?? first.description ?? first.selector)
        askAgain(item, false)
      }
      return
    }
    // Where focus lands differs between a button and an × even when both close the same window.
    const result = state + '\u001f' + JSON.stringify(effects.filter((effect) => !effect.startsWith('focus:')))
    for (const container of control?.containers ?? []) working.add(container)
    if (control?.native) nativeResults.add(result)
    else if ((depth || waits(control)) && nativeResults.has(result)) return
    // Steppers and clear buttons beside a field are often left out of the Tab order, because typing does the same.
    if (waits(control) && controls.some((field) => {
      const value = 'value:' + field.selector + '='
      return field.native && field.textEntry && effects.every((effect) => effect === 'focus:' + field.selector
        || (effect.startsWith(value) && effect.length - value.length <= (field.maxLength ?? Infinity)))
    })) return
    // A text wrapper inside an already evidenced card does not create a separate action.
    if (control?.delegate && control.ancestors?.some((ancestor) => effectsByControl.get(state + '\u001f' + ancestor) === fingerprint)) return
    effectsByControl.set(state + '\u001f' + first.selector, fingerprint)
    const file = effects.find((effect) => effect.startsWith('file:'))
    if (file) {
      const value = 'sample.txt'
      const success = { kind: 'file', selector: file.slice('file:'.length), equals: value } as const
      observed.push({ ...task, steps: [...setup, { ...first, action: 'upload', value, success }], success })
      return
    }
    // Opening with the arrow key may also highlight an option, so an announced state is the better promise.
    const announced = opening ? effects.filter((effect) => effect === 'attribute:' + first.selector + ':aria-expanded=true') : []
    const success = { kind: 'effect', selector: first.selector, effects: announced.length ? announced : effects } as const
    const action = ['checkbox', 'radio', 'switch'].includes(control?.role ?? '') ? 'space' : first.action
    const steps = [...setup, { ...first, action, success, ...(hover && { hover }) }]
    observed.push({ ...task, steps, success })
    if (!open(item, steps, after)) askAgain(item, true)
  }
  /** Queues the controls that appeared after these steps. False when nothing new appeared. */
  function open({ task, controls, depth }: Work, steps: Step[], after: Control[]): boolean {
    const previouslyVisible = new Set(controls.map((entry) => entry.selector))
    const revealed = after.filter((entry) => !previouslyVisible.has(entry.selector) && !entry.disabled)
    if (!revealed.length) return false
    const signature = revealed.map((entry) => entry.selector).sort().join('\u001f')
    if (signatures.has(signature)) return true
    if (depth >= stateDepth || explored.length >= stateLimit) {
      signatures.add(signature)
      unexplored++
      return true
    }
    const control = controls.find((entry) => entry.selector === steps.at(-1)!.selector)
    signatures.add(signature)
    const stateId = 'state-' + (explored.length + 1)
    explored.push({ path: steps.map((step) => step.selector), description: control?.description ?? task.goal,
      revealed: revealed.map((entry) => entry.selector) })
    const limited = new Set(revealed.slice(0, controlsPerState).map((entry) => entry.selector))
    skippedControls += revealed.length - limited.size
    const nested = deriveTasks({ ...inspection, controls: after, forms: [...new Set(after.flatMap((entry) => entry.form ? [entry.form] : []))] })
      .filter((candidate) => limited.has(candidate.steps.at(-1)!.selector))
      .map((child) => ({ child, native: after.find((entry) => entry.selector === child.steps.at(-1)!.selector)?.native }))
      .sort((left, right) => Number(right.native ?? false) - Number(left.native ?? false))
    for (const { child } of nested) {
      work.push({ task: { ...child, id: stateId + '-' + child.id }, setup: steps, controls: after, depth: depth + 1 })
    }
    return true
  }
  /** One choice from every group in front of a button: an option of a custom list, or something that marks itself as chosen. */
  function choices({ setup }: Work, others: { selector: string; group: string }[]): Step[] {
    const groups = new Map<string, Step[]>()
    for (const { steps } of observed) {
      const [opener, last] = [steps.at(-2), steps.at(-1)!]
      if (last.success.kind !== 'effect' || JSON.stringify(steps.slice(0, setup.length)) !== JSON.stringify(setup)) continue
      const own = steps.slice(setup.length)
      const place = others.find((other) => other.selector === own[0]?.selector)
      if (!place || own.length > 2) continue
      const changes = own.length === 2 ? 'dom:' + opener!.selector + ':' : 'attribute:' + last.selector + ':'
      const group = own.length === 2 ? opener!.selector : place.group
      if (!groups.has(group) && last.success.effects.some((effect) => effect.startsWith(changes))) groups.set(group, own)
    }
    return [...groups.values()].slice(0, 3).flat()
  }
  /** Many windows open only once a form is complete, so the button is pressed again with every field in front of it filled in. */
  async function submit(item: (typeof submissions)[number]): Promise<void> {
    const { task, setup, controls, answered } = item
    const button = task.steps.at(-1)!
    const before = controls.find((entry) => entry.selector === button.selector)!.before!
    const fields = before.fields.flatMap((selector) => controls.filter((entry) => entry.selector === selector)).map(controlStep).filter((step) => step.success.kind !== 'focus')
    const chosen = choices(item, before.others)
    for (const steps of [fields, ...(chosen.length ? [[...chosen, ...fields]] : [])]) {
      const path = [...setup, ...steps]
      const { effects, controls: after, interrupted } = await observe(source, button.selector, path)
      if (interrupted) return
      if (!effects.length) continue
      const success = { kind: 'effect', selector: button.selector, effects } as const
      const full = [...path, { ...button, success }]
      if (!answered) {
        observed.push({ ...task, steps: full, success })
        working.add(button.selector)
      }
      if (open(item, full, after) || !answered) return
    }
  }
  let [cursor, asked] = [0, 0]
  try {
    while (used() <= observationShare) {
      if (cursor < work.length) await probe(work[cursor++])
      else if (asked < submissions.length) await submit(submissions[asked++])
      else break
    }
  } catch (error) {
    if (!(error instanceof RunStopped)) throw error
  }
  inspection.noEffect = [...noEffect].filter(([selector]) => !working.has(selector)).map(([selector, description]) => ({ selector, description }))
  inspection.exploredStates = explored
  if (omitted) manual.push(uncertain('candidate-limit', count(omitted, 'more element') + ' that may react to a click were not tried.'))
  if (skippedControls) manual.push(uncertain('candidate-limit', count(skippedControls, 'more control') + ' in opened parts of the page were not tried.'))
  if (unexplored) manual.push(uncertain('candidate-limit', count(unexplored, 'further screen') + ' opened by a control were not explored.'))
  const untried = work.length - cursor + submissions.length - asked
  if (untried) manual.push(uncertain('time-budget', count(untried, 'control') + ' were not tried before the time for exploring ran out.'))
  if (manual.length) inspection.uncertain = manual
  return observed
}

/** A result that contains a random number or a changing text only has to change the same place each time. */
async function settleVolatileResults(port: PagePort, source: Source, tasks: Task[], results: TaskResult[]) {
  if (!port.observeClick) return
  for (const [index, task] of tasks.entries()) {
    const at = results[index].steps.findIndex((step) => !step.pass)
    const step = task.steps[at]
    if (step?.success.kind !== 'effect' || !results[index].steps[at].reached || results[index].steps[at].interrupted) continue
    const expected = step.success.effects
    const { effects: again } = await port.observeClick(source, step.selector, task.steps.slice(0, at))
    const stable = commonEffects(expected, again)
    if (JSON.stringify(stable) === JSON.stringify(expected)) continue
    if (!stable.length) { results[index].steps[at].mousePass = false; continue }
    const success = { ...step.success, effects: stable }
    const steps = task.steps.map((entry, position) => position === at ? { ...entry, success } : entry)
    tasks[index] = { ...task, steps, success: at === task.steps.length - 1 ? success : task.success }
    results[index] = await port.runTask(source, tasks[index])
  }
}

export interface Exploration { inspection: Inspection; tasks: Task[]; results: TaskResult[]; barriers: Barrier[] }

/** `used` tells how much of the run's time is gone. Work that no longer fits is listed for a person instead. */
export async function explore(port: PagePort, source: Source, tasks: Task[] | undefined, extras = true, used: () => number = () => 0): Promise<Exploration> {
  const inspection = await port.inspect(source, extras)
  if (hasPageScript(source)) inspection.scripted = true
  const checks = sourceChecks(source)
  if (checks.length) inspection.uncertain = [...checks, ...inspection.uncertain ?? []]
  let actualTasks = tasks ?? (extras || source.mode === 'user'
    ? await deriveEvidenceTasks(port, source, inspection, used) : deriveTasks(inspection))
  const results: TaskResult[] = []
  if (extras) {
    try {
      for (const task of actualTasks) {
        if (!tasks && used() > replayShare) throw new RunStopped('time-budget')
        results.push(await port.runTask(source, task))
      }
      if (!tasks) {
        actualTasks = [...actualTasks]
        await settleVolatileResults(port, source, actualTasks, results)
      }
      for (const [index, task] of actualTasks.entries()) results[index] = await withPresses(port, source, task, results[index])
    } catch (error) {
      if (!(error instanceof RunStopped)) throw error
      const missing = actualTasks.length - results.length
      if (missing) inspection.uncertain = [...inspection.uncertain ?? [],
        uncertain('time-budget', count(missing, 'task') + ' could not be replayed in time.')]
      actualTasks = actualTasks.slice(0, results.length)
    }
  }
  return { inspection, tasks: actualTasks, results, barriers: collectBarriers(inspection, extras ? actualTasks : [], results) }
}
