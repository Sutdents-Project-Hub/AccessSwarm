import type Axe from 'axe-core'
import { z } from 'zod'
import type { Control, Inspection, Issue, Observation, Predicate, Press, PressBy, PressKey, Step, StepResult, Task, TaskResult } from '../contracts'
import { includesEffect } from '../effect-match'
import { blindSpots, installShadowDiscovery } from './coverage'
import { ancestorSelectors, selectorFor, caption, describe, target } from './dom'
import {
  activity, beginEffect, click, currentEffects, defer, delegationRoot, dispatchEvent, hasClickBehavior, hasHoverHandler, hasMouseHandler,
  installListenerDiscovery, keyHandlersFor, listen, listeningContainers, mouseClick, mouseDrag, mouseEnter, mouseLeave, noteClick, noteIntent, noteNavigation, observedEffects,
} from './effects'
import { installEnvironment, pageProblems } from './environment'
import { colourRule, fieldLimits, isTextEntry, nearbyText, repeatablePattern, stateStyle, stepsBefore } from './evidence'
import { clearHover, hoverIssues, revealByHover } from './hover'
import { installOriginalAddresses } from './links'
import { presentationIssues, validationIssues } from './presentation'
import { budgetKey, channel, locationCallKey, locationSetKey, originalAddress, requestSchema } from './protocol'
import type { Request, Response } from './protocol'
import { clock, installTimerTracking, settle, waitFor, waitForEarlier, waitForTransitions, waitUntilQuiet } from './timing'
import { rendered, visible } from './visibility'
import { closeModal, focusWithIndicator, keyEvent, positionFor, stopFor, tabPath, walkTo } from './walk'
import type { WalkLog } from './walk'
import { wheelChecks } from './wheel'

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
const getAttribute = Element.prototype.getAttribute
const Keyboard = KeyboardEvent
const selectAll = document.querySelectorAll.bind(document)
const selectOne = document.querySelector.bind(document)
const getStyle = getComputedStyle.bind(window)
config.remove()
installListenerDiscovery()
installTimerTracking()
installShadowDiscovery()
installEnvironment({ listen, intent: noteIntent, navigate: noteNavigation })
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
/** What each condition pointed at before the key, because many pages redraw the control that was pressed. */
const pressed = new Map<string, Element>()
let clickedFile: HTMLInputElement | undefined
let simulating = false
let internalTask = false

function submitIntent(form: HTMLFormElement, submitter?: HTMLElement) {
  submitted.add(form)
  noteIntent('submit', selectorFor(form))
  if (!(form.noValidate || (submitter instanceof HTMLButtonElement && submitter.formNoValidate) || form.checkValidity())) return
  dispatchEvent.call(form, new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter }))
}

const localLocation = window.location
/** Links and scripts that stay on the page work as usual, so hash routes and skip links can be tested. */
function followFragment(fragment: string) {
  noteIntent('navigation', fragment)
  localLocation.hash = fragment
}

installOriginalAddresses()
if (userPage) {
  Object.defineProperty(window, locationSetKey, {
    value(receiver: object, property: string, value: unknown, lexicalAssign?: (input: unknown) => void) {
      if (receiver === localLocation || receiver === window || receiver === document) {
        if (property === 'hash' || String(value).startsWith('#')) followFragment(String(value))
        else noteNavigation(String(value))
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
  noteClick()
  for (let element: Element | null = event.target; element; element = element.parentElement) activated.add(element)
  if (event.target instanceof HTMLInputElement && event.target.type === 'file') {
    clickedFile = event.target
    noteIntent('file', selectorFor(event.target))
    if (simulating) preventDefault.call(event)
  }
  const link = event.target.closest('a[href],area[href]')
  const control = event.target.closest('button,input')
  if (link) afterBubble(event, () => {
    const destination = link.getAttribute(originalAddress) ?? link.getAttribute('href') ?? ''
    preventDefault.call(event)
    if (destination.startsWith('#')) followFragment(destination)
    else noteNavigation(destination)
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
    if (!navigationEvent.cancelable || navigationEvent.hashChange) return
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

const implicitSubmitTypes = 'text,search,url,tel,email,password,date,time,number,week,month,datetime-local'.split(',')

const pressable = 'input:not([type=hidden]),button,select,textarea,a[href],area[href],summary,[contenteditable]:not([contenteditable=false]),'
  + ['button', 'checkbox', 'switch', 'radio', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'tab', 'treeitem', 'gridcell', 'combobox', 'link', 'slider', 'spinbutton', 'textbox', 'searchbox']
    .map((role) => '[role=' + role + '][tabindex]').join() + ',[role=button],[role=checkbox],[role=menuitem],[role=combobox],[role=link]'
const native = pressable + ',[tabindex]'
const reactsToMouse = (element: Element) => hasClickBehavior(element) || hasHoverHandler(element) || !!delegationRoot(element)

/** A label often stands in for a file field or a checkbox that nobody can see or focus. */
function hiddenField(element: Element): HTMLInputElement | undefined {
  const field = element instanceof HTMLLabelElement ? element.control : null
  return field instanceof HTMLInputElement && ['file', 'checkbox', 'radio'].includes(field.type) && !field.disabled && !rendered(field) ? field : undefined
}

/** The picture of a card is often a second link to where its title goes, kept out of the Tab order on purpose. */
function repeatsLink(element: HTMLElement): boolean {
  if (!element.matches('a[href][tabindex]') || element.tabIndex >= 0 || hasMouseHandler(element)) return false
  const address = (link: Element) => getAttribute.call(link, originalAddress) || getAttribute.call(link, 'href')
  return address(element) !== '#' && [...selectAll('a[href]')].some((link) => link !== element && link instanceof HTMLElement
    && link.tabIndex >= 0 && address(link) === address(element) && visible(link))
}

/** Elements that share this text are written the same way, so a shared handler treats them the same. */
const lookalike = (element: Element) => [element.parentElement, element].map((node) => node && [node.localName, ...node.classList,
  ...[...node.attributes].filter(({ name }) => name.startsWith('data-') && !name.startsWith('data-accessswarm')).map(({ name }) => name)].join('.')).join('>').slice(0, 512)

function inventory(among: Iterable<Element> = selectAll('body *'), hidden = false): Control[] {
  const clickable: HTMLElement[] = []
  const fields = userPage ? [...selectAll('input,select,textarea')] : []
  return [...among].flatMap((element): Control[] => {
    if (!(element instanceof HTMLElement)) return []
    const hover = hasHoverHandler(element)
    const field = hiddenField(element)
    const prior = element.previousElementSibling
    const draggableBefore = element.matches('[draggable=true]') && prior?.matches('[draggable=true]') ? selectorFor(prior) : undefined
    const direct = hasClickBehavior(element) || !!draggableBefore || !!field || (hover && !element.querySelector('button,a[href],[tabindex]'))
    const delegate = !direct ? delegationRoot(element) : undefined
    const scripted = element !== document.body && (direct || !!delegate)
    if (!element.matches(native) && !scripted) return []
    // A heading or a dialog with a negative tabindex only receives focus from a link or a script. Nobody presses it.
    if (!scripted && element.tabIndex < 0 && !element.matches(pressable)) return []
    if (repeatsLink(element)) return []
    // A transparent native field on top of a styled box still takes the click and the focus.
    if (!hidden && !(element.matches('input,select,textarea') ? rendered(element) : visible(element))) return []
    const source = field ?? element
    const form = (source instanceof HTMLInputElement || source instanceof HTMLButtonElement
      || source instanceof HTMLSelectElement || source instanceof HTMLTextAreaElement) ? source.form : null
    const type = 'type' in source && typeof source.type === 'string' ? source.type : ''
    const containers = listeningContainers(element)
    const before = userPage && !element.matches('input:not([type=button],[type=submit],[type=image]),select,textarea,a[href]') ? stepsBefore(element, clickable, fields) : undefined
    clickable.push(element)
    return [{
      selector: selectorFor(element), tag: element.localName, role: element.getAttribute('role') ?? '',
      label: caption(element), description: describe(element), disabled: element.matches(':disabled,[aria-disabled=true]'),
      type, required: source.matches(':required'), form: form ? selectorFor(form) : null,
      href: getAttribute.call(element, 'href'),
      options: element instanceof HTMLSelectElement
        ? [...element.options].filter((option) => !option.disabled && !option.closest('optgroup[disabled]')).map((option) => option.value)
        : [],
      ...(draggableBefore && { draggableBefore }), ...(field && { labelFor: selectorFor(field) }),
      ...(element.matches('input[readonly],textarea[readonly]') && { readOnly: true }), ...fieldLimits(element),
      ...(getStyle(element).cursor === 'pointer' && { pointer: true }), ...(element.tabIndex >= 0 && element.matches('button,summary,input,select,textarea,a[href]') && { native: true }),
      ...((element.matches('[aria-selected=true],[aria-checked=true],[aria-current]:not([aria-current=false])')
        || (source instanceof HTMLInputElement && source.type === 'radio' && source.checked)) && { chosen: true }),
      ...(isTextEntry(element) && hasMouseHandler(element) && { opensOnClick: true }),
      ...(containers.length && { containers }), ...(before && { before }), behaviorExcluded: false, scripted, ...(delegate && { delegate, ancestors: ancestorSelectors(element), lookalike: lookalike(element) }),
    }]
  })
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

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
const isField = (element: Element): element is Field => element instanceof HTMLInputElement
  || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement
const setters = [HTMLInputElement, HTMLTextAreaElement, HTMLSelectElement]
  .map((type) => ({ type, set: Object.getOwnPropertyDescriptor(type.prototype, 'value')!.set! }))

/** Frameworks replace the setter on their own fields, so go through the browser's. */
function setValue(element: HTMLElement, value: string) {
  if (isField(element)) setters.find(({ type }) => element instanceof type)!.set.call(element, value)
  else element.textContent = value
}
const announce = (element: HTMLElement, type: string) => dispatchEvent.call(element, new Event(type, { bubbles: true }))

/** Types one key at a time, because a page can cancel single keys and limit the length. */
function typeText(element: HTMLElement, value: string, log: WalkLog) {
  const read = () => isField(element) ? element.value : element.textContent ?? ''
  const limit = 'maxLength' in element && typeof element.maxLength === 'number' && element.maxLength >= 0 ? element.maxLength : Infinity
  let started = false
  for (const key of value) {
    log.keys++
    if (keyEvent(element, 'keydown', key) && keyEvent(element, 'keypress', key)
      && dispatchEvent.call(element, new InputEvent('beforeinput', { data: key, inputType: 'insertText', bubbles: true, cancelable: true, composed: true }))) {
      const text = started ? read() : ''
      if (text.length < limit) {
        setValue(element, text + key)
        started = true
        dispatchEvent.call(element, new InputEvent('input', { data: key, inputType: 'insertText', bubbles: true, composed: true }))
      }
    }
    keyEvent(element, 'keyup', key)
  }
  if (started) announce(element, 'change')
}

function editValue(element: HTMLElement, value: string, log: WalkLog) {
  if (isField(element) ? element.disabled || ('readOnly' in element && element.readOnly) : !element.isContentEditable) return
  if (isTextEntry(element)) { typeText(element, value, log); return }
  if (element instanceof HTMLSelectElement) {
    const index = [...element.options].findIndex((option) => option.value === value)
    log.keys += Math.max(1, Math.abs(index - element.selectedIndex))
  } else log.keys += Math.max(1, value.replace(/\D/g, '').length)
  setValue(element, value)
  announce(element, 'input')
  announce(element, 'change')
}

function activate(element: HTMLElement, step: Step, log: WalkLog, by?: PressKey) {
  if (step.action === 'focus') return
  if (step.action === 'type' || step.action === 'select') { editValue(element, step.value ?? '', log); return }
  const key = ({
    enter: 'Enter', upload: 'Enter', space: ' ', escape: 'Escape', 'arrow-up': 'ArrowUp',
  } as const)[by ?? step.action]
  clickedFile = undefined
  log.keys++
  const release = key === ' '
  const triggerDefault = keyEvent(element, 'keydown', key)
  // A key that types a character sends a second event, to whatever holds focus by then. Enter operates native controls there.
  const typed = document.activeElement instanceof HTMLElement ? document.activeElement : element
  if (triggerDefault && (release || key === 'Enter') && keyEvent(typed, 'keypress', key) && !release) {
    if (nativeClick(typed, key)) click.call(typed)
    if (typed instanceof HTMLInputElement && implicitSubmitTypes.includes(typed.type) && typed.form) {
      const submitter = [...typed.form.elements].find((item) => item.matches('button[type=submit],button:not([type]),input[type=submit]'))
      if (submitter instanceof HTMLElement && !submitter.matches(':disabled')) click.call(submitter)
      else if (!submitter) typed.form.requestSubmit()
    }
  }
  if (triggerDefault && key === 'Escape') closeModal(element)
  // The release lands wherever focus is by then. A button only reacts when it saw both halves.
  const holder = document.activeElement ?? element
  const keyup = keyEvent(holder, 'keyup', key)
  if (triggerDefault && keyup && release && holder === element && nativeClick(element, key)) click.call(element)
  if (clickedFile && step.action === 'upload') sampleFile(clickedFile, step.value ?? 'sample.txt')
}

function pressArrowDown(element: HTMLElement, log: WalkLog) {
  log.keys++
  keyEvent(element, 'keydown', 'ArrowDown')
  keyEvent(document.activeElement ?? element, 'keyup', 'ArrowDown')
}

function check(predicate: Predicate): boolean {
  if (predicate.kind === 'effect') {
    const observed = currentEffects()
    return predicate.effects.every((expected) => includesEffect(observed, expected))
  }
  const element = selectOne(predicate.selector)
  if (predicate.kind === 'activated' || predicate.kind === 'submitted') {
    const before = pressed.get(predicate.selector) ?? element
    if (!before) return false
    pressed.set(predicate.selector, before)
    return (predicate.kind === 'activated' ? activated : submitted).has(before)
  }
  if (!element) return false
  switch (predicate.kind) {
    case 'focus': return document.activeElement === element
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
  }
}

const axeKinds: Record<string, Issue['kind']> = {
  'image-alt': 'missing-alt', label: 'missing-label', 'select-name': 'missing-label',
  'color-contrast': 'low-contrast',
}

function extraIssues(order: Inspection['order']): Issue[] {
  const issues: Issue[] = []
  const add = (kind: Issue['kind'], node: Element, evidence: string, wcag: string[], more?: Partial<Issue>) => {
    issues.push({ kind, selector: selectorFor(node), description: describe(node), evidence, wcag, ...more })
  }
  for (const node of selectAll('input[placeholder],textarea[placeholder]')) {
    if (!(node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) || !node.getClientRects().length) continue
    if (node.labels?.length || node.getAttribute('aria-label')?.trim() || node.getAttribute('title')?.trim()
      || node.getAttribute('aria-labelledby')?.split(/\s+/).some((id) => document.getElementById(id)?.textContent?.trim())) continue
    add('missing-label', node, 'Placeholder text is the only field label.', ['3.3.2'], nameEvidence(node))
  }
  issues.push(...presentationIssues())
  const initial = document.activeElement
  for (const { selector } of order) {
    const node = target(selector)
    if (node && !focusWithIndicator(node)) {
      add('removed-focus-ring', node, 'No focus indicator was observed on this control.', ['2.4.7'])
    }
  }
  if (initial instanceof HTMLElement && initial !== document.body) initial.focus({ preventScroll: true })
  else if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  return issues
}

/** What a field or picture without a name can be told apart by, also after the page has drawn it again. */
function nameEvidence(element: Element): Partial<Issue> {
  const by = element.localName === 'img' ? 'src' : 'placeholder'
  const value = getAttribute.call(element, by)?.trim()
  const has = (sign: string, text: string) => '[' + by + sign + '"' + text.replace(/["\\]/g, '\\$&') + '"]'
  // A picture written into the page has an address of many thousand letters. Its two ends are enough.
  const pattern = value && !/[\n\r\f]/.test(value) && element.localName + (value.length < 200 ? has('=', value) : has('^=', value.slice(0, 80)) + has('$=', value.slice(-80)))
  const nearby = by === 'placeholder' && nearbyText(element)
  return { ...(nearby && { nearbyText: nearby }), ...(pattern && pattern.length <= 512 && element.matches(pattern) && { pattern }),
    ...(value && by === 'placeholder' && value.length <= 200 && { hint: value }) }
}

/** Measured values behind a finding, so that a repair can be the smallest one that works. */
function axeEvidence(rule: string, element: Element, data: unknown): Partial<Issue> {
  if (axeKinds[rule] === 'missing-label' || axeKinds[rule] === 'missing-alt') return nameEvidence(element)
  if (rule !== 'color-contrast' || !data || typeof data !== 'object') return {}
  const { fgColor, bgColor, expectedContrastRatio } = data as Record<string, unknown>
  const required = Number.parseFloat(String(expectedContrastRatio))
  if (typeof fgColor !== 'string' || typeof bgColor !== 'string' || !required) return {}
  const source = colourRule(element)
  return { contrast: { foreground: fgColor, background: bgColor, required, ...(source && { rule: source }) } }
}

/** Text fields where the page swallows the space key. Runs last, because it presses a real handler. */
function spaceBlocked(): string[] {
  return [...selectAll('input,textarea,[contenteditable]')].flatMap((element) => {
    if (!(element instanceof HTMLElement) || !isTextEntry(element) || !rendered(element)
      || element.matches(':disabled,[readonly],[type=number],[type=email],[type=url]')) return []
    nativeFocus.call(element, { preventScroll: true })
    const typed = keyEvent(element, 'keydown', ' ') && keyEvent(element, 'keypress', ' ')
    keyEvent(element, 'keyup', ' ')
    return typed ? [] : [selectorFor(element)]
  })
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
      // The rule predates browsers that let Tab reach a scrolling box by itself.
      if (violation.id === 'scrollable-region-focusable' && order.some((stop) => stop.selector === selectorFor(element))) return []
      return [{
        ancestors: ancestorSelectors(element), kind: axeKinds[violation.id] ?? 'axe', description: describe(element),
        selector: selectorFor(element), evidence: violation.help, rule: violation.id,
        wcag: violation.tags.filter((tag) => /^wcag\d{3,4}$/.test(tag)), ...axeEvidence(violation.id, element, node.any[0]?.data),
      }]
    }),
  )
  const result: Inspection = { order, issues, controls: inventory(), forms: [...document.forms].map(selectorFor) }
  if (extras) {
    const uncertain: NonNullable<Inspection['uncertain']> = []
    const hover = hoverIssues(uncertain)
    issues.push(...extraIssues(order), ...hover.issues)
    result.controls.push(...inventory(hover.controls, true))
    uncertain.push(...blindSpots())
    simulating = true
    try {
      issues.push(...await validationIssues(uncertain))
      const blocked = spaceBlocked()
      if (blocked.length) result.spaceBlocked = blocked
    } finally { simulating = false }
    uncertain.push(...pageProblems())
    uncertain.push(...await wheelChecks())
    if (uncertain.length) result.uncertain = uncertain
  }
  return result
}

/** Repeats earlier steps with the mouse. False when one of them no longer gives its result. */
async function prepare(setup: Step[]): Promise<boolean> {
  for (const step of setup) {
    await appears(step.selector)
    const control = target(step.selector)
    if (!control) return false
    reportInteraction(control)
    beginEffect()
    mouseStep(control, step)
    if (!await waitFor(() => check(step.success))) return false
    await waitUntilQuiet()
  }
  return true
}

/** Operates one control exactly once and counts what the page does with it. The next way only follows one that did nothing. */
async function pressOnce(steps: Step[], ways: PressBy[]): Promise<Press[]> {
  const presses: Press[] = []
  simulating = true
  internalTask = true
  try {
    const step = steps[steps.length - 1]
    const control = await prepare(steps.slice(0, -1)) ? target(step.selector) : null
    if (!control) return presses
    reportInteraction(control)
    if (!visible(control)) revealByHover(control)
    for (const by of ways) {
      if (by === 'mouse') {
        beginEffect()
        mouseEnter(control)
        mouseStep(control, step)
      } else {
        const stop = stopFor(control) ?? control
        nativeFocus.call(stop, { preventScroll: true })
        // Asks what the page's own key handlers would do if the control could take focus.
        if (document.activeElement !== stop) { stop.tabIndex = 0; nativeFocus.call(stop, { preventScroll: true }) }
        if (document.activeElement !== stop) return presses
        await settle(0)
        beginEffect()
        activate(stop, step, { path: [], hidden: new Set(), keys: 0 }, by)
      }
      await waitUntilQuiet()
      const press = { pass: check(step.success), ...activity() }
      presses.push(press)
      if (press.pass || press.clicks || press.changes) break
    }
    return presses
  } finally {
    internalTask = false
    simulating = false
  }
}

function ancestorsOf(element: Element): Element[] {
  const parent = element.parentElement
  return parent && parent !== document.body ? [parent, ...ancestorsOf(parent)] : []
}

/** A read-only field that has no handler, or one that selects its text as Tab does too. No key has anything to add there. */
const textOnly = (element: Element) => (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) && element.readOnly
  && (!hasMouseHandler(element) || element.selectionStart !== element.selectionEnd)

async function observe(selector: string, setup: Step[] = []): Promise<Observation> {
  simulating = true
  try {
    const control = await prepare(setup) ? target(selector) : null
    if (!control) return { effects: [], controls: [] }
    reportInteraction(control)
    if (!visible(control)) revealByHover(control)
    const words = () => document.body.innerText
    // Not longer than this, because a menu often closes shortly after unless the pointer reaches what is in it.
    const left = mouseLeave(control)
    if (left) await settle(0)
    // Where nothing listens to the pointer, whatever changes now was started by leaving.
    const trailing = left && ![control, ...ancestorsOf(control)].some(hasHoverHandler)
    const before = words()
    beginEffect()
    mouseEnter(control)
    await (trailing ? waitForEarlier() : settle(0))
    const pointing = trailing ? [] : observedEffects()
    const hovered = trailing ? 0 : activity().changes
    const revealed = pointing.length > 0 && words() !== before
    beginEffect()
    mouseClick(control, true)
    // Allow browser-side navigation policy and the frame's load event to settle as well as page timers.
    await waitUntilQuiet()
    // Arriving at the control already focuses it for a keyboard user.
    const all = observedEffects().filter((effect) => effect !== 'focus:' + selector)
    // Keyboard focus scrolls the page as well, so a scroll position only counts when nothing else happened.
    const lasting = all.filter((effect) => !effect.startsWith('scroll:'))
    const clicked = lasting.length ? lasting : all
    const hover = pointing.length > 0 && !clicked.length
    const problems = pageProblems()
    if (revealed && !hover) problems.push({ reason: 'uncertain', code: 'hover-rule', selector,
      description: 'Pointing at "' + describe(control).slice(0, 80) + '" also shows something. Check that keyboard focus shows it too.' })
    const { clicks, changes } = activity()
    return { effects: hover ? pointing : clicked, press: { pass: true, clicks, changes: hovered + changes }, controls: inventory(), hover, ...(textOnly(control) && { textOnly: true }), ...(problems.length && { manual: problems }) }
  } finally {
    simulating = false
  }
}

function mouseStep(element: HTMLElement, step: Step) {
  if (step.action === 'focus') { nativeFocus.call(element); return }
  if (step.action === 'type' || step.action === 'select') {
    const field = element instanceof HTMLLabelElement && element.control ? element.control : element
    nativeFocus.call(field)
    editValue(field, step.value ?? '', { path: [], hidden: new Set(), keys: 0 })
    return
  }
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

type Evidence = Pick<StepResult, 'trap' | 'interaction' | 'dynamic' | 'trigger' | 'pattern' | 'textEntry' | 'restyled' | 'keyHandlers' | 'announcedButton'>

/** What a mouse user has to do for this step, which tells the kind of barrier apart. */
async function mouseReplay(task: Task, index: number, element: HTMLElement, evidence: Evidence) {
  const step = task.steps[index]
  const nextStep = task.steps[index + 1]
  const next = nextStep && target(nextStep.selector)
  const hiddenBefore = next && !visible(next)
  const before = check(step.success)
  mouseEnter(element)
  const hover = !before && check(step.success)
  mouseStep(element, step)
  await waitFor(() => check(step.success))
  const choice = nextStep?.success
  if (hover) evidence.interaction = 'hover-menu'
  else if (choice && (choice.kind === 'text' || choice.kind === 'value') &&
    !element.matches('input[readonly]') && element.contains(target(choice.selector)) && hiddenBefore) evidence.interaction = 'custom-select'
  else if (hiddenBefore && next && visible(next) && step.success.kind === 'attribute'
    && !element.matches('input,[role=button]') && !next.closest('table,dialog,[role=dialog],[role=grid]')
    && nextStep.action !== 'upload') evidence.interaction = 'unreachable-menu'
  else if (!nextStep && element.closest('form') && element.matches('button,input[type=submit],[role=button]')
    && ['text', 'submitted'].includes(step.success.kind)) evidence.interaction = 'failed-submit'
}

function outcomeText(step: StepResult): string {
  if (step.trap?.undisclosed) return 'Escape then Tab leaves ' + step.trap.selector + ', but nothing visible says so.'
  if (step.trap) return 'Tab ' + step.trap.reason + ' at ' + step.trap.selector + ' before ' + step.selector
  return step.pass ? 'Observed the expected result.' : step.reached
    ? 'The key did not produce the expected result.' : 'Tab did not reach the control.'
}

/** The step before may still be opening the part of the page that holds this control. */
const appears = (selector: string) => waitFor(() => { const element = target(selector); return !!element && rendered(element) })

async function runTask(task: Task, mouse = false): Promise<TaskResult> {
  const initial = new Set(selectAll('body *'))
  const log: WalkLog = { path: [], hidden: new Set(), keys: 0 }
  const issues = new Map<string, Issue>()
  const steps: TaskResult['steps'] = []
  activated = new WeakSet()
  submitted = new WeakSet()
  pressed.clear()
  internalTask = true
  simulating = true
  try {
    for (const [index, step] of task.steps.entries()) {
      await appears(step.selector)
      const element = target(step.selector)
      const evidence: Evidence = {}
      const keysBefore = log.keys
      if (element && !initial.has(element)) evidence.dynamic = true
      if (element && isTextEntry(element)) evidence.textEntry = true
      if (element && !mouse) evidence.keyHandlers = keyHandlersFor(element)
      delete log.trap
      if (mouse) {
        clearHover()
        const trigger = element && !visible(element) ? revealByHover(element) : undefined
        if (trigger) evidence.trigger = selectorFor(trigger)
      }
      beginEffect()
      pressed.clear()
      const already = check(step.success)
      const reached = element !== null && (mouse ? rendered(element) : await walkTo(step.selector, log))
      if (log.trap) evidence.trap = log.trap
      if (reached) {
        if (userPage) reportInteraction(element)
        if (mouse) await mouseReplay(task, index, element, evidence)
        // Focus or arrow keys can produce the result on their own. Pressing again could undo it.
        else if (already || !check(step.success)) {
          const focused = document.activeElement instanceof HTMLElement ? document.activeElement : element
          const style = stateStyle(focused)
          // Text fields open their list with the arrow key, because Enter may already have another meaning.
          const list = step.action === 'enter' && step.success.kind !== 'submitted' && positionFor(step.selector).textEntry
          if (focused.matches('[role=button]:not(button,input,summary,a[href])')) evidence.announcedButton = true
          if (list) pressArrowDown(focused, log)
          if (!list || !await waitFor(() => check(step.success))) {
            activate(focused, step, log)
            await waitFor(() => check(step.success))
          }
          if (focused.isConnected) {
            const after = stateStyle(focused)
            const restyled = Object.keys(style).filter((name) => style[name] !== after[name])
            if (restyled.length) evidence.restyled = restyled
          }
        }
      }
      if (!mouse && !reached && element && !visible(element)) {
        const trigger = revealByHover(element, true)
        if (trigger) evidence.trigger = selectorFor(trigger)
        clearHover()
      }
      const pass = reached && check(step.success)
      if ((!pass || evidence.announcedButton) && element) {
        const pattern = repeatablePattern(element, reactsToMouse)
        if (pattern) evidence.pattern = pattern
      }
      if (!mouse && pass && ['enter', 'space', 'select'].includes(step.action)) {
        for (const issue of presentationIssues()) issues.set(issue.kind + ' ' + issue.selector, issue)
      }
      const result: StepResult = { selector: step.selector, action: step.action, reached, pass, ...evidence, keys: log.keys - keysBefore, detail: '' }
      steps.push({ ...result, detail: outcomeText(result) })
    }
    const problems = pageProblems()
    return {
      taskId: task.id, steps, ...(issues.size && { issues: [...issues.values()] }), focusPath: log.path, hiddenFocus: [...log.hidden],
      pass: steps.every((step) => step.pass) && await waitFor(() => check(task.success)),
      ...(!mouse && { effort: { keys: log.keys, stops: log.path.length } }), ...(problems.length && { manual: problems }),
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
      if (request.selector) await appears(request.selector)
      const element = request.selector && target(request.selector)
      pressed.clear()
      for (const node of element ? [element, element.closest('form')] : []) if (node) pressed.set(selectorFor(node), node)
      if (element) reportInteraction(element)
      beginEffect()
      return { id, command, result: true }
    }
    case 'press': return { id, command, result: await pressOnce(request.steps, request.by) }
    case 'observe': return { id, command, result: await observe(request.selector, request.setup) }
    case 'position': {
      await waitForTransitions()
      return { id, command, result: positionFor(request.selector) }
    }
    case 'check': return { id, command, result: request.immediate
      ? check(request.predicate) : await waitFor(() => check(request.predicate)) }
    case 'focus': {
      const element = target(request.selector)
      element?.focus()
      return { id, command, result: !!element && document.activeElement === element }
    }
    case 'activate': {
      const element = target(request.step.selector)
      simulating = true
      try {
        if (!element || document.activeElement !== element) return { id, command, result: false }
        beginEffect()
        activate(element, request.step, { path: [], hidden: new Set(), keys: 0 })
        return { id, command, result: await waitFor(() => check(request.step.success)) }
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
