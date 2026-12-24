import type Axe from 'axe-core'
import { z } from 'zod'
import { tabbable } from 'tabbable'
import type { Control, FocusNode, Inspection, Issue, Observation, Predicate, Step, Task, TaskResult } from '../contracts'
import { presentationIssues, validationIssues } from './presentation'
import { hoverIssues } from './hover'
import { ancestorSelectors, selectorFor, caption, describe, target } from './dom'
import { budgetKey, channel, locationCallKey, locationSetKey, requestSchema } from './protocol'
import type { Request, Response } from './protocol'
import {
  beginEffect, click, clock, defer, delegationRoot, dispatchEvent, hasClickBehavior,
  installListenerDiscovery, listen, hasHoverHandler, mouseClick, mouseDrag, mouseEnter, noteIntent, noteNavigation, observedEffects, settle, userEffectWindowMs,
} from './effects'

z.config({ jitless: true })

const axe = (window as Window & { axe?: typeof Axe }).axe
const config = document.currentScript
if (!(config instanceof HTMLScriptElement)) throw new Error('Missing page agent configuration.')
const nonce = config.nonce
const parentOrigin = config.dataset.accessswarmParent
const userPage = config.dataset.accessswarmAgent === 'user'
const parentWindow = window.parent
const post = parentWindow.postMessage.bind(parentWindow)
const stopPropagation = Event.prototype.stopImmediatePropagation
const preventDefault = Event.prototype.preventDefault
const nativeFocus = HTMLElement.prototype.focus
const Keyboard = KeyboardEvent
const selectAll = document.querySelectorAll.bind(document)
const selectOne = document.querySelector.bind(document)
const getStyle = getComputedStyle.bind(window)
config.remove()
installListenerDiscovery()
let budgetStarted = 0
let lastCheckpoint = 0
Object.defineProperty(window, budgetKey, {
  value() {
    const time = clock()
    if (time - lastCheckpoint > 50 || !lastCheckpoint) budgetStarted = time
    lastCheckpoint = time
    if (time - budgetStarted < 1200) return
    send({ command: 'stalled', id: 0, message: 'The page script did not yield. AccessSwarm closed the preview.' })
    throw new Error('Preview script exceeded the synchronous loop budget.')
  },
})
if (!nonce || !parentOrigin) throw new Error('Incomplete page agent configuration.')

let activated = new WeakSet<Element>()
let submitted = new WeakSet<Element>()
let clickedFile: HTMLInputElement | undefined
let simulating = false
let internalTask = false

function submitIntent(form: HTMLFormElement, submitter?: HTMLElement) {
  submitted.add(form)
  noteIntent('submit', selectorFor(form))
  if (!(form.noValidate || (submitter instanceof HTMLButtonElement && submitter.formNoValidate) || form.checkValidity())) return
  dispatchEvent.call(form, new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter }))
}

if (userPage) {
  const localLocation = window.location
  Object.defineProperty(window, locationSetKey, {
    value(receiver: object, property: string, value: unknown, lexicalAssign?: (input: unknown) => void) {
      if (receiver === localLocation || receiver === window || receiver === document) {
        noteNavigation(String(value))
      } else if (lexicalAssign) lexicalAssign(value)
      else Reflect.set(receiver, property, value)
      return value
    },
  })
  Object.defineProperty(window, locationCallKey, {
    value(receiver: object, method: string, ...args: unknown[]) {
      if (receiver === localLocation) {
        noteNavigation(method === 'reload' ? localLocation.href : String(args[0]))
        return
      }
      return Reflect.apply(Reflect.get(receiver, method), receiver, args)
    },
  })
  const remove = Element.prototype.remove
  const nested = 'iframe,frame,object,embed,portal,fencedframe'
  const guard = new MutationObserver(() => {
    for (const element of selectAll(nested)) remove.call(element)
    for (const meta of selectAll('meta[http-equiv="refresh" i]')) {
      noteNavigation(meta.getAttribute('content')?.match(/;\s*url\s*=\s*(.+)/i)?.[1]?.replace(/^['"]|['"]$/g, '') ?? localLocation.href)
      remove.call(meta)
    }
  })
  guard.observe(document, { childList: true, subtree: true })
  for (const api of ['RTCPeerConnection', 'webkitRTCPeerConnection']) {
    if (api in window) Object.defineProperty(window, api, { value: undefined, configurable: false, writable: false })
  }
  HTMLFormElement.prototype.requestSubmit = function (submitter?: HTMLElement | null) {
    submitIntent(this, submitter ?? undefined)
  }
  HTMLFormElement.prototype.submit = function () {
    submitted.add(this)
    noteIntent('submit', selectorFor(this))
  }
}
listen.call(document, 'click', (event: Event) => {
  if (!(event.target instanceof Element)) return
  for (let element: Element | null = event.target; element; element = element.parentElement) activated.add(element)
  if (event.target instanceof HTMLInputElement && event.target.type === 'file') {
    clickedFile = event.target
    noteIntent('file', selectorFor(event.target))
    if (simulating) preventDefault.call(event)
  }
  const link = event.target.closest('a[href],area[href]')
  const control = event.target.closest('button,input')
  if (link) afterBubble(event, () => {
    const destination = link.getAttribute('data-accessswarm-navigation') ?? link.getAttribute('href') ?? ''
    noteNavigation(destination)
    preventDefault.call(event)
  })
  if (userPage && (control instanceof HTMLButtonElement || control instanceof HTMLInputElement)
    && (control.type === 'submit' || control.type === 'image') && control.form && !control.disabled) {
    const form = control.form
    afterBubble(event, () => {
      preventDefault.call(event)
      submitIntent(form, control)
    })
  }
}, true)
listen.call(document, 'submit', (event: Event) => {
  const form = event.target
  if (!(form instanceof HTMLFormElement)) return
  submitted.add(form)
  noteIntent('submit', selectorFor(form))
  afterBubble(event, () => preventDefault.call(event))
}, true)

function afterBubble(event: Event, callback: () => void) {
  const remove = EventTarget.prototype.removeEventListener
  const complete = (candidate: Event) => {
    if (candidate !== event) return
    remove.call(window, event.type, complete)
    if (!event.defaultPrevented) callback()
  }
  listen.call(window, event.type, complete)
  void settle().then(() => remove.call(window, event.type, complete))
}

function reportInteraction(element: HTMLElement) {
  send({ command: 'interaction', id: 0, notice: { selector: selectorFor(element), description: describe(element) } })
}

listen.call(window, 'click', (event: Event) => {
  if (!event.isTrusted || !(event.target instanceof HTMLElement)) return
  const element = event.target.closest('button,a,input,summary,[role=button],[tabindex]')
  reportInteraction(element instanceof HTMLElement ? element : event.target)
}, true)

if (userPage && window.navigation) {
  listen.call(window.navigation, 'navigate', (event: Event) => {
    const navigationEvent = event as NavigateEvent
    if (!navigationEvent.cancelable) return
    noteNavigation(navigationEvent.destination.url)
    preventDefault.call(event)
  })
}
listen.call(document, 'keydown', (event: Event) => {
  if (!(event instanceof Keyboard) || event.key !== 'Escape' || internalTask || !event.isTrusted) return
  defer(() => {
    if (!event.defaultPrevented) send({ command: 'escape', id: 0 })
  })
})

type Reply = Response extends infer R ? R extends Response ? Omit<R, 'channel' | 'nonce'> : never : never
function send(response: Reply): void {
  post({ channel, nonce, ...response }, parentOrigin ?? '*')
}

function tabElements(): HTMLElement[] {
  const modal = selectOne('dialog:modal')
  const root = modal instanceof HTMLElement ? modal : document.body
  const candidates = tabbable(root, { includeContainer: modal !== null })
  // Chrome includes the first enabled radio when no radio in the group is checked.
  const groups = new Map<string, Set<HTMLInputElement>>()
  for (const element of candidates) {
    if (element instanceof HTMLInputElement && element.type === 'radio' && element.name) {
      const key = JSON.stringify([element.form && selectorFor(element.form), element.name])
      const group = groups.get(key) ?? new Set()
      group.add(element)
      groups.set(key, group)
    }
  }
  const redundant = new Set([...groups.values()].flatMap((group) => [...group].slice(1)))
  return candidates.filter((element): element is HTMLElement => element instanceof HTMLElement
    && !(element instanceof HTMLInputElement && redundant.has(element)))
}

function tabPath(): FocusNode[] {
  return tabElements().map((element) => {
    const { left, top, width, height } = element.getBoundingClientRect()
    return {
      selector: selectorFor(element), label: caption(element), tabIndex: element.tabIndex,
      rect: { x: left + scrollX, y: top + scrollY, width, height },
    }
  })
}

const implicitSubmitTypes = 'text,search,url,tel,email,password,date,time,number,week,month,datetime-local'.split(',')

function inventory(): Control[] {
  const native = 'input:not([type=hidden]),button,select,textarea,a[href],area[href],summary,[contenteditable]:not([contenteditable=false]),[tabindex],[role=button],[role=checkbox],[role=menuitem],[role=combobox],[role=link]'
  return [...selectAll('body *')].flatMap((element) => {
    const hover = hasHoverHandler(element)
    const prior = element.previousElementSibling
    const draggableBefore = element.matches('[draggable=true]') && prior?.matches('[draggable=true]') ? selectorFor(prior) : undefined
    const direct = hasClickBehavior(element) || !!draggableBefore || (hover && !element.querySelector('button,a[href],[tabindex]'))
    const delegate = !direct ? delegationRoot(element) : undefined
    const scripted = element !== document.body && (direct || !!delegate)
    if (!element.matches(native) && !scripted) return []
    if (!(element instanceof HTMLElement) || element.getClientRects().length === 0
      || getStyle(element).visibility !== 'visible' || element.closest('[inert]')) return []
    const form = (element instanceof HTMLInputElement || element instanceof HTMLButtonElement
      || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement) ? element.form : null
    const type = 'type' in element && typeof element.type === 'string' ? element.type : ''
    return [{
      selector: selectorFor(element), tag: element.localName, role: element.getAttribute('role') ?? '',
      label: caption(element), description: describe(element), disabled: element.matches(':disabled,[aria-disabled=true]'),
      type, required: element.matches(':required'), form: form ? selectorFor(form) : null,
      href: element.getAttribute('href'),
      options: element instanceof HTMLSelectElement
        ? [...element.options].filter((option) => !option.disabled && !option.closest('optgroup[disabled]')).map((option) => option.value)
        : [],
      ...(draggableBefore && { draggableBefore }), ...(hover && { hover: true }),
      ...(element.matches('input[readonly],textarea[readonly]') && { readOnly: true }),
      behaviorExcluded: false, scripted, ...(delegate && { delegate, ancestors: ancestorSelectors(element) }),
    }]
  })
}

function keyEvent(element: HTMLElement, type: 'keydown' | 'keyup', key: string): boolean {
  return dispatchEvent.call(element, new Keyboard(type, { key, bubbles: true, cancelable: true, composed: true }))
}

type Trap = NonNullable<TaskResult['steps'][number]['trap']>
function walkTo(element: HTMLElement, path: string[], hidden: Set<string>, trapped: (trap: Trap) => void): boolean {
  const visited = new Set<Element>()
  const limit = tabElements().length + 2
  for (let count = 0; count < limit; count++) {
    const current = document.activeElement
    if (current === element) return true
    if (current && visited.has(current)) return false
    if (current) visited.add(current)
    const nodes = tabElements()
    const index = current instanceof HTMLElement ? nodes.indexOf(current) : -1
    const destination = nodes[(index + 1) % nodes.length]
    if (!destination) return false
    const origin = current instanceof HTMLElement ? current : document.body
    if (origin.hasAttribute('data-tab-exit')) {
      keyEvent(origin, 'keydown', 'Escape')
      keyEvent(origin, 'keyup', 'Escape')
    }
    const allowed = keyEvent(origin, 'keydown', 'Tab')
    if (allowed && document.activeElement === current) {
      const before = focusStyle(destination)
      nativeFocus.call(destination)
      if (document.activeElement === destination) {
        path.push(selectorFor(destination))
        if (missingFocus(destination, before)) hidden.add(selectorFor(destination))
      }
      keyEvent(destination, 'keyup', 'Tab')
    } else if (document.activeElement instanceof HTMLElement && document.activeElement !== current) {
      path.push(selectorFor(document.activeElement))
    }
    if (document.activeElement === origin && origin !== destination && origin !== document.body && nodes.includes(element)) {
      trapped({ selector: selectorFor(origin), reason: allowed ? 'refocused' : 'cancelled' })
      return false
    }
  }
  return document.activeElement === element
}

function sampleFile(input: HTMLInputElement, name: string): void {
  const transfer = new DataTransfer()
  transfer.items.add(new File(['AccessSwarm keyboard check'], name, { type: 'application/octet-stream' }))
  input.files = transfer.files
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

function nativeClick(element: HTMLElement, key: string): boolean {
  if (element.matches(':disabled,[aria-disabled=true]')) return false
  if (element.matches('button,input:is([type=button],[type=submit],[type=reset],[type=image],[type=file]),summary')) {
    return key === 'Enter' || key === ' '
  }
  if (element.matches('input:is([type=checkbox],[type=radio])')) return key === ' '
  return element.matches('a[href],area[href]') && key === 'Enter'
}

function editValue(element: HTMLElement, value: string): boolean {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) {
    if (element.disabled || ('readOnly' in element && element.readOnly)) return false
    element.value = value
  } else if (element.isContentEditable) element.textContent = value
  else return false
  element.dispatchEvent(new Event('input', { bubbles: true }))
  element.dispatchEvent(new Event('change', { bubbles: true }))
  return true
}

function activate(element: HTMLElement, step: Step): boolean {
  if (step.action === 'focus') return document.activeElement === element
  if (step.action === 'type' || step.action === 'select') return editValue(element, step.value ?? '')
  const key = ({
    enter: 'Enter', upload: 'Enter', space: ' ', escape: 'Escape', 'arrow-up': 'ArrowUp',
  } as const)[step.action]
  clickedFile = undefined
  const release = key === ' '
  const triggerDefault = keyEvent(element, 'keydown', key)
  if (triggerDefault && !release && nativeClick(element, key)) click.call(element)
  if (triggerDefault && key === 'Enter' && element instanceof HTMLInputElement
    && implicitSubmitTypes.includes(element.type) && element.form) {
    const submitter = [...element.form.elements].find((item) => item.matches('button[type=submit],button:not([type]),input[type=submit]'))
    if (submitter instanceof HTMLElement && !submitter.matches(':disabled')) click.call(submitter)
    else if (!submitter) element.form.requestSubmit()
  }
  if (triggerDefault && key === 'Escape' && element.closest('dialog:modal') instanceof HTMLDialogElement) {
    const dialog = element.closest('dialog:modal') as HTMLDialogElement
    const cancel = new Event('cancel', { cancelable: true })
    if (dialog.dispatchEvent(cancel)) dialog.close()
  }
  const keyup = keyEvent(element, 'keyup', key)
  if (triggerDefault && keyup && release && nativeClick(element, key)) click.call(element)
  if (clickedFile && step.action === 'upload') sampleFile(clickedFile, step.value ?? 'sample.txt')
  return true
}

function check(predicate: Predicate): boolean {
  const element = selectOne(predicate.selector)
  if (!element) return false
  switch (predicate.kind) {
    case 'focus': return document.activeElement === element
    case 'effect': return predicate.effects.every((expected) => observedEffects().includes(expected))
    case 'activated': return activated.has(element)
    case 'file': return element instanceof HTMLInputElement && element.files?.[0]?.name === predicate.equals
    case 'text': return element.textContent?.includes(predicate.includes) ?? false
    case 'attribute': return element.getAttribute(predicate.name) === predicate.equals
    case 'value': return (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
      || element instanceof HTMLSelectElement) ? element.value === predicate.equals
      : element instanceof HTMLElement && element.isContentEditable && element.textContent === predicate.equals
    case 'checked': return element instanceof HTMLInputElement && element.checked === predicate.equals
    case 'before': {
      const other = selectOne(predicate.other)
      return other !== null && Boolean(element.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING)
    }
    case 'submitted': return submitted.has(element)
  }
}

const axeKinds: Record<string, Issue['kind']> = {
  'image-alt': 'missing-alt', label: 'missing-label', 'select-name': 'missing-label',
  'color-contrast': 'low-contrast',
}

function focusStyle(element: HTMLElement) {
  const style = getStyle(element)
  return {
    outlined: style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) > 0,
    shadow: style.boxShadow,
    border: style.borderColor,
    background: style.backgroundColor,
  }
}

function missingFocus(element: HTMLElement, before: ReturnType<typeof focusStyle>): boolean {
  const after = focusStyle(element)
  if (after.outlined || before.shadow !== after.shadow || before.border !== after.border || before.background !== after.background) {
    return false
  }
  return element.matches(':focus-visible') || /(?:^|;)\s*outline\s*:\s*(?:none|0)/i.test(element.getAttribute('style') ?? '')
}

function extraIssues(order: FocusNode[]): Issue[] {
  const issues: Issue[] = []
  const add = (kind: Issue['kind'], node: Element, evidence: string, wcag: string[]) => {
    issues.push({ kind, selector: selectorFor(node), description: describe(node), evidence, wcag })
  }
  for (const node of selectAll('input[placeholder],textarea[placeholder]')) {
    if (!(node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) || !node.getClientRects().length) continue
    if (node.labels?.length || node.getAttribute('aria-label')?.trim() || node.getAttribute('title')?.trim()
      || node.getAttribute('aria-labelledby')?.split(/\s+/).some((id) => document.getElementById(id)?.textContent?.trim())) continue
    add('missing-label', node, 'Placeholder text is the only field label.', ['3.3.2'])
  }
  issues.push(...presentationIssues())
  const initial = document.activeElement
  for (const { selector } of order) {
    const node = target(selector)
    if (!node) continue
    const before = focusStyle(node)
    node.focus({ preventScroll: true })
    if (document.activeElement === node && missingFocus(node, before)) {
      add('removed-focus-ring', node, 'No focus indicator was observed on this control.', ['2.4.7'])
    }
  }
  if (initial instanceof HTMLElement && initial !== document.body) initial.focus({ preventScroll: true })
  else if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  return issues
}

async function inspect(extras: boolean): Promise<Inspection> {
  const order = tabPath()
  if (!axe) throw new Error('Scanning is disabled in playback-only frames.')
  const scan = await axe.run(document, { iframes: false, resultTypes: ['violations'] })
  const issues: Issue[] = scan.violations.flatMap((violation) =>
    violation.nodes.flatMap((node) => {
      const first = node.target[0]
      if (typeof first !== 'string') return []
      const element = selectOne(first)
      if (!element) return []
      return [{
        ancestors: ancestorSelectors(element), kind: axeKinds[violation.id] ?? 'axe', description: describe(element),
        selector: selectorFor(element), evidence: violation.help, rule: violation.id,
        wcag: violation.tags.filter((tag) => /^wcag\d{3,4}$/.test(tag)),
      }]
    }),
  )
  const result: Inspection = { order, issues, controls: inventory(), forms: [...document.forms].map(selectorFor) }
  if (extras) {
    issues.push(...extraIssues(order), ...hoverIssues())
    const uncertain: NonNullable<Inspection['uncertain']> = []
    simulating = true
    try {
      issues.push(...await validationIssues(uncertain, userPage))
    } finally { simulating = false }
    if (uncertain.length) result.uncertain = uncertain
  }
  return result
}

async function observe(selector: string, setup: Step[] = []): Promise<Observation> {
  simulating = true
  try {
    for (const step of setup) {
      const control = target(step.selector)
      if (!control) return { effects: [], controls: [] }
      reportInteraction(control)
      mouseStep(control, step)
      await settle(userPage ? userEffectWindowMs : 0)
    }
    const control = target(selector)
    if (!control) return { effects: [], controls: [] }
    reportInteraction(control)
    beginEffect()
    mouseEnter(control)
    const hover = observedEffects().length > 0
    mouseClick(control)
    // Allow browser-side navigation policy and the frame's load event to settle as well as DOM callbacks.
    await settle(userPage ? userEffectWindowMs : 0)
    return { effects: observedEffects(), controls: inventory(), hover }
  } finally {
    simulating = false
  }
}

function mouseStep(element: HTMLElement, step: Step) {
  if (step.action === 'focus') { nativeFocus.call(element); return }
  if (step.action === 'type' || step.action === 'select') { activate(element, step); return }
  if (step.action === 'arrow-up' && step.success.kind === 'before') {
    const item = target(step.success.selector)
    const destination = target(step.success.other)
    if (item && destination) {
      mouseDrag(item, destination)
    }
    return
  }
  // A real click focuses native controls before their handlers run. Dialogs use that focus to restore the opener.
  clickedFile = undefined
  mouseClick(element, true)
  if (clickedFile && step.action === 'upload') sampleFile(clickedFile, step.value ?? 'sample.txt')
}

async function runTask(task: Task, mouse = false): Promise<TaskResult> {
  const initial = new Set(selectAll('body *'))
  const focusPath: string[] = []
  const hidden = new Set<string>()
  const issues = new Map<string, Issue>()
  const steps: TaskResult['steps'] = []
  activated = new WeakSet()
  submitted = new WeakSet()
  internalTask = true
  simulating = true
  try {
    for (const step of task.steps) {
      const element = target(step.selector)
      const evidence: Pick<TaskResult['steps'][number], 'trap' | 'interaction' | 'dynamic'> = {}
      if (element && !initial.has(element)) evidence.dynamic = true
      const reached = element !== null && (mouse ? !!element.getClientRects().length && getStyle(element).visibility === 'visible'
        : walkTo(element, focusPath, hidden, (trap) => { evidence.trap = trap }))
      if (step.success.kind === 'effect') beginEffect()
      if (reached) {
        if (userPage) reportInteraction(element)
        if (mouse) {
          const nextStep = task.steps[steps.length + 1]
          const next = nextStep && target(nextStep.selector)
          const hiddenBefore = next && !next.getClientRects().length
          const before = check(step.success)
          mouseEnter(element)
          const hover = !before && check(step.success)
          mouseStep(element, step)
          const choice = nextStep?.success
          if (hover) evidence.interaction = 'hover-menu'
          else if (choice && (choice.kind === 'text' || choice.kind === 'value') &&
            !element.matches('input[readonly]') && element.contains(target(choice.selector)) && hiddenBefore) evidence.interaction = 'custom-select'
          else if (hiddenBefore && next?.getClientRects().length && step.success.kind === 'attribute'
            && !element.matches('input,[role=button]') && !next.closest('table,dialog,[role=dialog],[role=grid]')
            && nextStep.action !== 'upload') evidence.interaction = 'unreachable-menu'
          else if (!nextStep && element.closest('form') && element.matches('button,input[type=submit],[role=button]')
            && ['text', 'submitted'].includes(step.success.kind)) evidence.interaction = 'failed-submit'
        }
        else activate(element, step)
      }
      if (reached) await settle(userPage && step.success.kind === 'effect' ? userEffectWindowMs : 0)
      const pass = reached && check(step.success)
      if (!mouse && pass && ['enter', 'space', 'select'].includes(step.action)) {
        for (const issue of presentationIssues()) issues.set(issue.kind + ' ' + issue.selector, issue)
      }
      steps.push({
        selector: step.selector, action: step.action, reached, pass, ...evidence,
        detail: evidence.trap ? 'Tab ' + evidence.trap.reason + ' at ' + evidence.trap.selector + ' before ' + step.selector
          : pass ? 'Observed the expected result.' : reached
          ? 'The key did not produce the expected result.' : 'Tab did not reach the control.',
      })
    }
    return {
      taskId: task.id, steps, ...(issues.size && { issues: [...issues.values()] }), focusPath, hiddenFocus: [...hidden],
      pass: steps.every((step) => step.pass) && check(task.success),
    }
  } finally {
    internalTask = false
    simulating = false
  }
}

async function dispatch(request: Request): Promise<Reply> {
  const { id, command } = request
  switch (command) {
    case 'inspect': return { id, command, result: await inspect(request.extras) }
    case 'path': return { id, command, result: tabPath() }
    case 'task': return { id, command, result: await runTask(request.task, request.mouse) }
    case 'begin': {
      const element = request.selector && target(request.selector)
      if (element) reportInteraction(element)
      beginEffect()
      return { id, command, result: true }
    }
    case 'observe': return { id, command, result: await observe(request.selector, request.setup) }
    case 'check':
      if (userPage && request.predicate.kind === 'effect') await settle(userEffectWindowMs)
      return { id, command, result: check(request.predicate) }
    case 'focus': {
      const element = target(request.selector)
      element?.focus()
      return { id, command, result: !!element && document.activeElement === element }
    }
    case 'activate': {
      const element = target(request.step.selector)
      simulating = true
      try {
        return { id, command, result: !!element && document.activeElement === element
          && activate(element, request.step) && check(request.step.success) }
      } finally {
        simulating = false
      }
    }
  }
}

let tail = Promise.resolve()
listen.call(window, 'message', (event: Event) => {
  if (!(event instanceof MessageEvent) || event.source !== parentWindow || event.origin !== parentOrigin) return
  const parsed = requestSchema.safeParse(event.data)
  if (!parsed.success || parsed.data.nonce !== nonce || parsed.data.id === 0) return
  stopPropagation.call(event)
  const request = parsed.data
  tail = tail.then(async () => {
    try {
      send(await dispatch(request))
    } catch (error) {
      send({ command: 'error', id: request.id, message: String(error).slice(0, 512) })
    }
  })
}, true)
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => send({ command: 'ready', id: 0 }), { once: true })
} else send({ command: 'ready', id: 0 })
