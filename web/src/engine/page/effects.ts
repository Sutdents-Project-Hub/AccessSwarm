import { selectorFor } from './dom'
import { beginAction } from './timing'

const nativeListen = EventTarget.prototype.addEventListener
const nativeDispatch = EventTarget.prototype.dispatchEvent
const nativeClick = HTMLElement.prototype.click
const microtask = queueMicrotask.bind(window)
const query = document.querySelectorAll.bind(document)
const parseUrl = URL
const mouseTypes = new Set(['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup'])
const hoverTypes = new Set(['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'pointermove', 'mousemove'])
// The preview has no keyboard equivalent to compare these with, so a person has to look.
const otherGestures = new Set(['dblclick', 'contextmenu', 'auxclick', 'touchstart', 'touchend'])
const keyTypes = ['keydown', 'keypress', 'keyup']
const listeners = new WeakSet<EventTarget>()
const keyListeners = new WeakMap<EventTarget, number>()
const hoverListeners = new WeakSet<EventTarget>()
const gestureTargets = new Map<EventTarget, Set<string>>()
const wheelTypes = ['wheel', 'mousewheel']
const wheelListeners = new Map<EventTarget, { types: Set<string>; passive: boolean }>()
const clickable = 'button,input,select,textarea,a[href],area[href],summary,[role=button],[role=checkbox],[role=menuitem],[role=combobox],[role=link],[onclick],[onpointerdown],[onpointerup],[onmousedown],[onmouseup]'
const delegateTargets = 'a,div,span,li,label,p,img,article,tr,td,th,option,[data-action],[data-href],[tabindex]'
const textMarkup = 'br,wbr,strong,b,em,i,small,s,u,mark,sub,sup,abbr'

/** Stands in for `:hover` in preview style sheets. Never part of the source or of an observed effect. */
export const hoverMarker = 'data-accessswarm-hover'
/*
 * Results describe what visitors get, not how it is marked up for assistive technology. Otherwise a list that the
 * page redraws would count as a different result as soon as its rows can take focus.
 */
const semantics = new RegExp(' (?:tabindex|role|aria-[\\w-]+|' + hoverMarker + ')="[^"]*"', 'g')
const content = (html: string) => html.replace(semantics, '')

/** Only what was added, or removed. The rest of a large container may differ for unrelated reasons. */
function changedContent(element: Element, changes: MutationRecord[]): string {
  const added = new Set(changes.flatMap((record) => [...record.addedNodes]).filter((node) => node.parentNode === element))
  const text = changes.filter((record) => record.type === 'characterData' && record.target.parentNode === element).map((record) => record.target)
  const nodes = [...element.childNodes].filter((node) => added.has(node) || text.includes(node))
  if (nodes.length) return nodes.map((node) => node instanceof Element ? node.outerHTML : node.textContent ?? '').join('')
  return 'without ' + changes.flatMap((record) => [...record.removedNodes]).map((node) => node.textContent?.trim()).filter(Boolean).join(' ')
}

/** Inline styles as the difference to before, so that declarations nobody touched do not count. */
function changedStyle(before: Element | undefined, after: Element): string {
  const read = (element: Element | undefined) => new Map(((element as HTMLElement | undefined)?.style ? [...(element as HTMLElement).style] : [])
    .map((name) => [name, (element as HTMLElement).style.getPropertyValue(name)]))
  const [old, now] = [read(before), read(after)]
  return [...new Set([...old.keys(), ...now.keys()])].sort().filter((name) => old.get(name) !== now.get(name))
    .map((name) => name + ':' + (now.get(name) ?? '')).join(';')
}

/*
 * React listens for everything at the root of its page and keeps each element's own handlers in a property of that
 * element. Read from there, they are as good as listeners on the element, and the root itself says nothing.
 */
const reactNames: Record<string, string> = { dblclick: 'doubleclick' }
const listensForReact = (node: EventTarget) => Object.keys(node).some((key) => key.startsWith('_reactListening'))
function reactHandles(element: EventTarget, type: string): boolean {
  const key = Object.keys(element).find((name) => name.startsWith('__reactProps$'))
  const props: unknown = key && Reflect.get(element, key)
  const wanted = 'on' + (reactNames[type] ?? type)
  return !!props && typeof props === 'object' && Object.entries(props).some(([name, value]) => typeof value === 'function' && name.toLowerCase() === wanted)
}
/** Whether an element has its own handler for this event, other than one added with `addEventListener`. */
const handles = (element: EventTarget, type: string) => typeof Reflect.get(element, 'on' + type) === 'function' || reactHandles(element, type)

export const listen = nativeListen
export const dispatchEvent = nativeDispatch
export const click = nativeClick
export const defer = microtask

/** A page-wide listener that never looks at its event does the same thing wherever the click lands. */
function ignoresTarget(handler: EventListenerOrEventListenerObject): boolean {
  if (typeof handler !== 'function' || handler.length > 0) return false
  const code = Function.prototype.toString.call(handler)
  return !/\b(?:event|arguments)\b|\.\.\.|\[native code\]/.test(code)
}

export function installListenerDiscovery() {
  EventTarget.prototype.addEventListener = function (type, handler, options) {
    // A bare `addEventListener(...)` listens on the window and has no `this`.
    const node = (this as EventTarget | undefined) ?? window
    if (listensForReact(node)) return nativeListen.call(this, type, handler, options)
    const pageWide = node === window || node === document || node === document.documentElement || node === document.body
    if (handler && hoverTypes.has(type)) hoverListeners.add(node)
    if (handler && keyTypes.includes(type)) keyListeners.set(node, (keyListeners.get(node) ?? 0) + 1)
    if (handler && mouseTypes.has(type) && !(pageWide && ignoresTarget(handler))) listeners.add(node)
    if (handler && otherGestures.has(type)) gestureTargets.set(node, (gestureTargets.get(node) ?? new Set()).add(type))
    if (handler && wheelTypes.includes(type)) {
      const known = wheelListeners.get(node)
      const passive = typeof options === 'object' && options?.passive === true
      wheelListeners.set(node, { types: new Set([...known?.types ?? [], type]), passive: passive && (known?.passive ?? true) })
    }
    return nativeListen.call(this, type, handler, options)
  }
}

/** Everything that listens to the mouse wheel. `passive` listeners have promised not to stop the page from scrolling. */
export function wheelTargets(): { node: EventTarget; types: string[]; passive: boolean }[] {
  const found = new Map(wheelListeners)
  for (const element of query('*')) for (const type of wheelTypes) {
    if (handles(element, type)) found.set(element, { types: new Set([...found.get(element)?.types ?? [], type]), passive: false })
  }
  return [...found].map(([node, { types, passive }]) => ({ node, types: [...types], passive }))
}

/** Elements that react to a double click, right click or touch, with the names of those events. */
export function otherGestureTargets(): { element: Element | null; types: string[] }[] {
  const found = new Map(gestureTargets)
  for (const element of query('*')) {
    for (const type of otherGestures) {
      if (handles(element, type)) found.set(element, (found.get(element) ?? new Set()).add(type))
    }
  }
  return [...found].flatMap(([node, types]) => {
    const element = node instanceof Element ? node : null
    if (element && !element.isConnected) return []
    // Touch handlers beside a click handler are the same action for another device.
    const names = [...types].filter((type) => !type.startsWith('touch') || !(listeners.has(node) || (element && hasMouseHandler(element))))
    return names.length ? [{ element, types: names }] : []
  })
}

/** Handlers that hear a key pressed on this element, on the way from the element up to the window. */
export function keyHandlersFor(element: Element): number {
  const path: EventTarget[] = [document, window]
  for (let node: Element | null = element; node; node = node.parentElement) path.push(node)
  return path.reduce((total, node) => total + (keyListeners.get(node) ?? 0)
    + keyTypes.filter((type) => handles(node, type)).length, 0)
}

export function hasMouseHandler(element: Element): boolean {
  return listeners.has(element) || [...mouseTypes].some((type) => handles(element, type))
}

export function hasHoverHandler(element: Element): boolean {
  return hoverListeners.has(element) || [...hoverTypes].some((type) => handles(element, type))
}

/** Whether anything from this element up to the window listens to the pointer moving onto it. */
export function hoverIsHeard(element: Element): boolean {
  for (let node: Element | null = element; node; node = node.parentElement) if (hasHoverHandler(node)) return true
  return [document, window].some((node) => hoverListeners.has(node) || [...hoverTypes].some((type) => handles(node, type)))
}

export function hasClickBehavior(element: Element): boolean {
  return hasMouseHandler(element) || element.matches(clickable + ',[data-href],[data-action]')
}

/** Elements around this one that listen for clicks, often on behalf of what is inside them. */
export function listeningContainers(element: Element): string[] {
  const found: string[] = []
  for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) if (hasMouseHandler(node)) found.push(selectorFor(node))
  return found
}

/** The outer edge of what the page itself shows as one thing to click, such as a card with a heading and a price. */
const pointed = (element: Element) => !!element.textContent?.trim() && getComputedStyle(element).cursor === 'pointer'
  && !!element.parentElement && getComputedStyle(element.parentElement).cursor !== 'pointer'

export function delegationRoot(element: Element): string | undefined {
  if (!element.matches(delegateTargets) || element.matches('main,body,html,[role=main]')) return
  const informative = element.matches('article,tr,img,[data-action],[data-href],[tabindex]')
    || (element.textContent?.trim() && ([...element.children].every((child) => child.matches(textMarkup))
      || [...element.childNodes].some((child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim())))
    || pointed(element)
  if (!informative) return
  for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
    if (hasMouseHandler(ancestor)) return selectorFor(ancestor)
    if (ancestor.matches(clickable)) return
  }
  if ([document, window].some((node) => listeners.has(node) || [...mouseTypes].some((type) => {
    const handler: unknown = Reflect.get(node, 'on' + type)
    return typeof handler === 'function' && !ignoresTarget(handler as EventListener)
  }))) return 'html'
}

const Observer = MutationObserver
const records: MutationRecord[] = []
let pendingObserver: MutationObserver | undefined
let previousFocus: Element | null = null
let previousValues = new Map<Element, string>()
let previousScroll = ''
let previousPopovers = new Set<Element>()
let previousNodes = new WeakMap<Node, Node>()
const inert = document.implementation.createHTMLDocument('')
const intents = new Set<string>()
let intentCount = 0
let clickCount = 0

function values() {
  return new Map(Array.from(query('input,select,textarea'), (node) => {
    const element = node as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    const value = element instanceof HTMLInputElement && ['checkbox', 'radio'].includes(element.type)
      ? String(element.checked) : element.value
    return [element, value]
  }))
}

/** The browser keeps this state to itself: no attribute and no text changes when a popover opens. */
function popovers() {
  try { return new Set<Element>(query(':popover-open')) } catch { return new Set<Element>() }
}

function scrollState(): string {
  return JSON.stringify([scrollX, scrollY, ...Array.from(query('*')).filter((el) => el.scrollTop || el.scrollLeft)
    .map((el) => [selectorFor(el), el.scrollLeft, el.scrollTop])])
}

/** Keeps a copy of the page as it was, so writing back the same value is not mistaken for a result. */
function remember() {
  previousNodes = new WeakMap()
  const pair = (node: Node, copy: Node) => {
    previousNodes.set(node, copy)
    let child = node.firstChild
    let twin = copy.firstChild
    while (child && twin) { pair(child, twin); child = child.nextSibling; twin = twin.nextSibling }
  }
  // An inert document neither upgrades custom elements nor loads anything.
  pair(document.documentElement, inert.importNode(document.documentElement, true))
}

export function beginEffect() {
  pendingObserver?.disconnect()
  records.length = 0
  intents.clear()
  intentCount = 0
  clickCount = 0
  beginAction()
  previousFocus = document.activeElement
  previousValues = values()
  previousScroll = scrollState()
  previousPopovers = popovers()
  remember()
  pendingObserver = new Observer((changes) => records.push(...changes))
  pendingObserver.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true })
}

export function noteIntent(type: string, value: string) {
  intents.add(type + ':' + value)
  intentCount++
}

export function noteClick() { clickCount++ }

const announced = /^(?:tabindex|role|aria-.*)$/
/** How much the page did since `beginEffect`. Doing the same thing twice can leave the same page behind, but not the same count. */
export function activity(): { clicks: number; changes: number } {
  if (pendingObserver) records.push(...pendingObserver.takeRecords())
  const changes = records.filter((record) => record.attributeName !== hoverMarker && !announced.test(record.attributeName ?? '')).length
  return { clicks: clickCount, changes: changes + intentCount }
}

export function noteNavigation(destination: string) {
  if (!destination) return
  try {
    noteIntent('navigation', new parseUrl(destination, document.baseURI).href)
  } catch {
    noteIntent('navigation', destination)
  }
}

export function currentEffects(): string[] {
  const findings = new Set(intents)
  if (pendingObserver) records.push(...pendingObserver.takeRecords())
  const checked = new Set<string>()
  const numbers = new Map<Element, number>()
  for (const record of records) {
    const element = record.target instanceof Element ? record.target : record.target.parentElement
    if (!element?.isConnected || record.attributeName === hoverMarker) continue
    const number = numbers.get(element) ?? numbers.size
    numbers.set(element, number)
    const key = number + ' ' + (record.type === 'attributes' ? record.attributeName : '')
    if (checked.has(key)) continue
    checked.add(key)
    const before = previousNodes.get(element) as Element | undefined
    if (record.type === 'attributes' && record.attributeName) {
      const value = element.getAttribute(record.attributeName)
      // A new element that gets its role and tab stop right after it was drawn is still the same drawing.
      if (before ? before.getAttribute(record.attributeName) === value : /^(?:tabindex|role)$/.test(record.attributeName)) continue
      findings.add('attribute:' + selectorFor(element) + ':' + record.attributeName + '='
        + (record.attributeName === 'style' ? changedStyle(before, element) : value))
    } else {
      if (before && content(before.innerHTML) === content(element.innerHTML)) continue
      const changes = records.filter((entry) => entry.type !== 'attributes' && (entry.target === element || entry.target.parentNode === element))
      findings.add('dom:' + selectorFor(element) + ':' + content(changedContent(element, changes)).slice(0, 600))
    }
  }
  const active = document.activeElement
  // Focus on the page itself means that nothing has it. A key may well do better than that.
  if (active && active !== previousFocus && active !== document.body) findings.add('focus:' + selectorFor(active))
  for (const [element, value] of values()) {
    if (previousValues.has(element) && value !== previousValues.get(element)) findings.add('value:' + selectorFor(element) + '=' + value)
  }
  const shown = popovers()
  for (const element of new Set([...shown, ...previousPopovers])) {
    if (shown.has(element) !== previousPopovers.has(element)) findings.add('popover:' + selectorFor(element) + '=' + (shown.has(element) ? 'open' : 'closed'))
  }
  const scroll = scrollState()
  if (scroll !== previousScroll) findings.add('scroll:' + scroll)
  return [...findings].map((effect) => effect.slice(0, 2048)).sort()
}

/** The recorded promise is capped. Checks compare it with everything that happened. */
export const observedEffects = () => currentEffects().slice(0, 32)

function pointer(element: HTMLElement, type: string, buttons = 0, bubbles = true) {
  const rect = element.getBoundingClientRect()
  const init = { bubbles, composed: bubbles, cancelable: bubbles, button: 0, buttons, detail: 1,
    clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }
  return nativeDispatch.call(element, type.startsWith('pointer') || type === 'click'
    ? new PointerEvent(type, { ...init, pointerType: 'mouse', pointerId: 1, isPrimary: true })
    : new MouseEvent(type, init))
}

let previousPointer: HTMLElement | undefined
export function mouseEnter(element: HTMLElement) {
  if (previousPointer === element) return
  const ancestors: HTMLElement[] = []
  for (let node: HTMLElement | null = element; node && !node.contains(previousPointer ?? null); node = node.parentElement) {
    ancestors.unshift(node)
  }
  for (let node = previousPointer; node && !node.contains(element); node = node.parentElement ?? undefined) {
    pointer(node, 'pointerleave', 0, false)
    pointer(node, 'mouseleave', 0, false)
  }
  previousPointer = element
  pointer(element, 'pointerover')
  for (const node of ancestors) pointer(node, 'pointerenter', 0, false)
  pointer(element, 'mouseover')
  for (const node of ancestors) pointer(node, 'mouseenter', 0, false)
  pointer(element, 'pointermove')
  pointer(element, 'mousemove')
}

/** Takes the pointer off the last control, so that a menu closing behind it does not count as something the next one does. */
export function mouseLeave(next: HTMLElement): boolean {
  let shared: HTMLElement | null = previousPointer?.isConnected ? previousPointer : null
  while (shared && !shared.contains(next)) shared = shared.parentElement
  if (!shared || shared === previousPointer) return false
  mouseEnter(shared)
  return true
}

function down(element: HTMLElement) {
  mouseEnter(element)
  return pointer(element, 'pointerdown', 1) && pointer(element, 'mousedown', 1)
}

export function mouseClick(element: HTMLElement, focus = false) {
  // A mouse can only press what is in view, so taking focus never scrolls the page.
  if (down(element) && focus && element.tabIndex >= 0) element.focus({ preventScroll: true })
  pointer(element, 'pointerup')
  pointer(element, 'mouseup')
  pointer(element, 'click')
}

export function mouseDrag(item: HTMLElement, destination: HTMLElement) {
  const dataTransfer = new DataTransfer()
  function drag(node: HTMLElement, type: string) {
    const { left, top, width, height } = node.getBoundingClientRect()
    return nativeDispatch.call(node, new DragEvent(type, {
      dataTransfer, bubbles: true, cancelable: true, clientX: left + width / 2, clientY: top + height / 3,
    }))
  }
  down(item)
  if (drag(item, 'dragstart')) {
    pointer(destination, 'pointermove', 1)
    pointer(destination, 'mousemove', 1)
    drag(destination, 'dragenter')
    if (!drag(destination, 'dragover')) drag(destination, 'drop')
    drag(item, 'dragend')
  }
  pointer(destination, 'pointerup')
  pointer(destination, 'mouseup')
}
