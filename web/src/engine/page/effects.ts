import { selectorFor } from './dom'

const nativeListen = EventTarget.prototype.addEventListener
const nativeDispatch = EventTarget.prototype.dispatchEvent
const nativeClick = HTMLElement.prototype.click
const microtask = queueMicrotask.bind(window)
const now = performance.now.bind(performance)
const timeout = setTimeout.bind(window)
const query = document.querySelectorAll.bind(document)
const parseUrl = URL
const mouseTypes = new Set(['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup'])
const listeners = new WeakSet<EventTarget>()
const clickable = 'button,input,select,textarea,a[href],area[href],summary,[role=button],[role=checkbox],[role=menuitem],[role=combobox],[role=link],[onclick],[onpointerdown],[onpointerup],[onmousedown],[onmouseup]'
const delegateTargets = 'a,div,span,li,label,p,img,article,tr,[data-action],[data-href],[tabindex]'
const textMarkup = 'br,wbr,strong,b,em,i,small,s,u,mark,sub,sup,abbr'

export const listen = nativeListen
export const dispatchEvent = nativeDispatch
export const click = nativeClick
export const clock = now
export const defer = microtask
export const userEffectWindowMs = 65
export const settle = (delay = 0) => new Promise<void>((resolve) => timeout(resolve, delay))

export function installListenerDiscovery() {
  EventTarget.prototype.addEventListener = function (type, handler, options) {
    if (handler && mouseTypes.has(type)) listeners.add(this)
    return nativeListen.call(this, type, handler, options)
  }
}

export function hasMouseHandler(element: Element): boolean {
  return listeners.has(element) || Array.from(mouseTypes, (type) => Reflect.get(element, 'on' + type))
    .some((value) => typeof value === 'function')
}

export function hasClickBehavior(element: Element): boolean {
  return hasMouseHandler(element) || element.matches(clickable + ',[data-href],[data-action]')
}

export function delegationRoot(element: Element): string | undefined {
  if (!element.matches(delegateTargets) || element.matches('main,body,html,[role=main]')) return
  const informative = element.matches('article,tr,img,[data-action],[data-href],[tabindex]')
    || (element.textContent?.trim() && ([...element.children].every((child) => child.matches(textMarkup))
      || [...element.childNodes].some((child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim())))
  if (!informative) return
  for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
    if (hasMouseHandler(ancestor)) return selectorFor(ancestor)
    if (ancestor.matches(clickable)) return
  }
  if (listeners.has(document) || listeners.has(window)) return 'html'
}

const Observer = MutationObserver
const records: MutationRecord[] = []
let pendingObserver: MutationObserver | undefined
let previousFocus: Element | null = null
let previousValues = new Map<Element, string>()
let previousScroll = ''
const intents = new Set<string>()

function values() {
  return new Map(Array.from(query('input,select,textarea'), (node) => {
    const element = node as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    const value = element instanceof HTMLInputElement && ['checkbox', 'radio'].includes(element.type)
      ? String(element.checked) : element.value
    return [element, value]
  }))
}

function scrollState(): string {
  return JSON.stringify([scrollX, scrollY, ...Array.from(query('*')).filter((el) => el.scrollTop || el.scrollLeft)
    .map((el) => [selectorFor(el), el.scrollLeft, el.scrollTop])])
}

export function beginEffect() {
  pendingObserver?.disconnect()
  records.length = 0
  intents.clear()
  previousFocus = document.activeElement
  previousValues = values()
  previousScroll = scrollState()
  pendingObserver = new Observer((changes) => records.push(...changes))
  pendingObserver.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
}

export function noteIntent(type: string, value: string) {
  intents.add(type + ':' + value)
}

export function noteNavigation(destination: string) {
  if (!destination) return
  try {
    noteIntent('navigation', new parseUrl(destination, document.baseURI).href)
  } catch {
    noteIntent('navigation', destination)
  }
}

export function observedEffects(): string[] {
  const findings = new Set(intents)
  if (pendingObserver) records.push(...pendingObserver.takeRecords())
  for (const record of records) {
    const element = record.target instanceof Element ? record.target : record.target.parentElement
    if (!element) continue
    const selector = selectorFor(element)
    if (record.type === 'attributes' && record.attributeName) {
      findings.add('attribute:' + selector + ':' + record.attributeName + '=' + element.getAttribute(record.attributeName))
    } else {
      findings.add('dom:' + selector + ':' + element.innerHTML.slice(0, 600))
    }
  }
  const active = document.activeElement
  if (active && active !== previousFocus) findings.add('focus:' + selectorFor(active))
  for (const [element, value] of values()) {
    if (previousValues.has(element) && value !== previousValues.get(element)) findings.add('value:' + selectorFor(element) + '=' + value)
  }
  const scroll = scrollState()
  if (scroll !== previousScroll) findings.add('scroll:' + scroll)
  return [...findings].map((effect) => effect.slice(0, 2048)).sort().slice(0, 32)
}

export function mouseClick(element: HTMLElement) {
  const event = { bubbles: true, cancelable: true, composed: true, detail: 1, button: 0 }
  if (nativeDispatch.call(element, new PointerEvent('pointerdown', { ...event, pointerType: 'mouse', buttons: 1 }))) {
    nativeDispatch.call(element, new MouseEvent('mousedown', { ...event, buttons: 1 }))
  }
  nativeDispatch.call(element, new PointerEvent('pointerup', { ...event, pointerType: 'mouse' }))
  nativeDispatch.call(element, new MouseEvent('mouseup', event))
  nativeDispatch.call(element, new MouseEvent('click', event))
}
