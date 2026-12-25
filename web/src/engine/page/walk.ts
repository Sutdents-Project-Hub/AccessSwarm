import { tabbable } from 'tabbable'
import type { FocusNode, Position } from '../contracts'
import { walkToControl } from '../walker'
import type { ArrowKey, Walk } from '../walker'
import { caption, selectorFor, target } from './dom'
import { click, dispatchEvent } from './effects'
import { isTextEntry } from './evidence'
import { finishTransitions } from './timing'
import { readable, rendered, visuallyHidden } from './visibility'

const nativeFocus = HTMLElement.prototype.focus
const Keyboard = KeyboardEvent
const selectAll = document.querySelectorAll.bind(document)
const selectOne = document.querySelector.bind(document)
const getStyle = getComputedStyle.bind(window)

export interface WalkLog extends Walk { hidden: Set<string> }

const namedKeys: Record<string, [code: string, number: number]> = {
  Enter: ['Enter', 13], ' ': ['Space', 32], Tab: ['Tab', 9], Escape: ['Escape', 27],
  ArrowLeft: ['ArrowLeft', 37], ArrowUp: ['ArrowUp', 38], ArrowRight: ['ArrowRight', 39], ArrowDown: ['ArrowDown', 40],
}

/** Many pages still read `keyCode`, `which` or `code`, so a simulated key carries what a real one would. */
export function keyEvent(element: Element, type: 'keydown' | 'keypress' | 'keyup', key: string): boolean {
  const upper = key.toUpperCase()
  const [code, number] = namedKeys[key] ?? (/^[A-Z]$/.test(upper) ? ['Key' + upper, upper.charCodeAt(0)] : /^\d$/.test(key) ? ['Digit' + key, key.charCodeAt(0)] : ['', 0])
  const character = key === 'Enter' ? 13 : key.charCodeAt(0)
  const value = type === 'keypress' ? character : number
  return dispatchEvent.call(element, new Keyboard(type, {
    key, code, keyCode: value, which: value, charCode: type === 'keypress' ? character : 0, bubbles: true, cancelable: true, composed: true,
  }))
}

/** Chromium lets Tab stop on a scrolling box that holds nothing focusable. */
function scrollers(root: HTMLElement, stops: Set<Element>): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('*')].filter((element) => {
    if (stops.has(element) || element.scrollHeight <= element.clientHeight + 1 && element.scrollWidth <= element.clientWidth + 1) return false
    if (element.hasAttribute('tabindex') || element.matches('textarea,input,select')) return false
    const { overflowX, overflowY } = getStyle(element)
    const scrolls = (/auto|scroll/.test(overflowY) && element.scrollHeight > element.clientHeight + 1)
      || (/auto|scroll/.test(overflowX) && element.scrollWidth > element.clientWidth + 1)
    return scrolls && rendered(element) && ![...stops].some((stop) => element.contains(stop))
  })
}

export function tabElements(): HTMLElement[] {
  const modal = selectOne('dialog:modal')
  const root = modal instanceof HTMLElement ? modal : document.body
  let candidates = tabbable(root, { includeContainer: modal !== null }).filter((element): element is HTMLElement => element instanceof HTMLElement)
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
  const redundant = new Set<Element>([...groups.values()].flatMap((group) => [...group].slice(1)))
  candidates = candidates.filter((element) => !redundant.has(element))
  for (const box of scrollers(root, new Set(candidates))) {
    const index = candidates.findIndex((element) => element.tabIndex <= 0
      && box.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)
    candidates.splice(index < 0 ? candidates.length : index, 0, box)
  }
  return candidates
}

export function tabPath(): FocusNode[] {
  return tabElements().map((element) => {
    const { left, top, width, height } = element.getBoundingClientRect()
    return {
      selector: selectorFor(element), label: caption(element), tabIndex: element.tabIndex,
      rect: { x: left + scrollX, y: top + scrollY, width, height },
    }
  })
}

const active = () => document.activeElement === document.body || document.activeElement === document.documentElement
  ? null : document.activeElement

/** Native controls with several tab stops inside, and components whose inner focus the document cannot see. */
function segmented(element: Element | null): boolean {
  return !!element && (element.matches('input:is([type=date],[type=time],[type=month],[type=week],[type=datetime-local]),audio,video')
    || element.shadowRoot !== null || element.localName.includes('-'))
}

const widgets = '[role=tablist],[role=menu],[role=menubar],[role=toolbar],[role=listbox],[role=radiogroup],[role=grid],[role=treegrid],[role=tree]'

/** The option a widget points at while focus itself stays on the widget. */
const descendant = (element: Element | null) => {
  const id = element?.getAttribute('aria-activedescendant')
  return id ? document.getElementById(id) : null
}

/** One of several like controls is a tab stop and the others wait for arrow keys, however deep each one sits in its own box. */
function roving(focused: Element, wanted: Element): boolean {
  const kind = (element: Element) => element.localName + ' ' + (element.getAttribute('role') ?? '')
  if (wanted.getAttribute('tabindex') !== '-1' || kind(focused) !== kind(wanted)) return false
  let box = focused.parentElement
  while (box && !box.contains(wanted)) box = box.parentElement
  return [...box?.querySelectorAll<HTMLElement>(wanted.localName) ?? []]
    .filter((peer) => kind(peer) === kind(wanted) && peer.tabIndex >= 0 && rendered(peer)).length === 1
}

/** True when arrow keys, not Tab, are the documented way from the focused control to the wanted one. */
function arrowKeys(focused: Element | null, step: Element): boolean {
  const wanted = step instanceof HTMLLabelElement && step.control ? step.control : step
  if (!focused || focused === wanted) return false
  if (focused instanceof HTMLInputElement && wanted instanceof HTMLInputElement && focused.type === 'radio' && wanted.type === 'radio') {
    return !!wanted.name && focused.name === wanted.name && focused.form === wanted.form && !wanted.disabled
  }
  const owned = (focused.getAttribute('aria-controls') ?? focused.getAttribute('aria-owns') ?? '').split(/\s+/)
  return (!!focused.closest(widgets)?.contains(wanted)
    || (focused.matches('[role=combobox],[aria-haspopup]') && owned.some((id) => id && document.getElementById(id)?.contains(wanted)))
    || (wanted.getAttribute('tabindex') === '-1' && focused.parentElement === wanted.parentElement) || roving(focused, wanted))
    && !tabElements().includes(wanted as HTMLElement)
}

/*
 * A step names what a mouse user would press. Focus counts as being there when it is on that element,
 * on the native field its label operates, or on a control that wraps the whole label inside it.
 */
function reaches(focused: Element | null, wanted: Element): boolean {
  if (!focused) return false
  if (focused === wanted || descendant(focused) === wanted) return true
  if (wanted instanceof HTMLLabelElement && wanted.control === focused) return true
  const words = (element: Element) => element.textContent?.replace(/\s+/g, ' ').trim()
  return wanted.contains(focused) && wanted instanceof HTMLElement && wanted.tabIndex < 0
    && focused.matches('button,a[href],[role=button],[role=link]') && !!words(focused) && words(focused) === words(wanted)
}

/** The tab stop that operates a control, which can be a native field behind its label or a button inside it. */
export const stopFor = (wanted: Element): HTMLElement | undefined => tabElements().find((stop) => reaches(stop, wanted))

const leaving = /\btab\b|\b(?:leave|exit|get out|move on)\b|離開|离开|跳出|移出|退出/i
/** WCAG 2.1.2 asks that visitors are told how to leave. Only text they can see near the control counts. */
function exitHint(control: Element | null): string | undefined {
  const region = control?.closest('form,fieldset,section,article,aside,dialog,[role=dialog],[role=region],[role=group],main,body')
  if (!control || !region) return undefined
  for (const element of [region, ...region.querySelectorAll('*:not(script,style,template,option,textarea)')]) {
    if (control.contains(element) || ![...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && /\besc(?:ape)?\b/i.test(node.textContent ?? ''))) continue
    if (!readable(element)) continue
    // Key names are often marked up on their own, so read the sentence around them.
    for (let block: Element | null = element, depth = 0; block instanceof HTMLElement && region.contains(block) && depth < 3; block = block.parentElement, depth++) {
      const text = block.innerText
      if (text.length > 400) break
      if (leaving.test(text.replace(/\besc(?:ape)?\b/gi, ''))) return text
    }
  }
  return undefined
}

const vertical = '[aria-orientation=vertical],[role=menu],[role=listbox],[role=tree]'
/** The arrow that leads from here to the wanted control, by row and column in a grid and by reading order elsewhere. */
function direction(focused: Element, from: Element, wanted: Element): Pick<Position, 'arrows' | 'grid'> {
  const [here, there] = [from, wanted].map((element) => element.closest('[role=grid],[role=treegrid]') && element.closest('[role=row],tr'))
  const grid = !!here && !!there
  // Each item of a menu bar can open a menu of its own, so the widget that holds both controls decides.
  let widget = focused.closest(widgets)
  while (widget && !widget.contains(wanted)) widget = widget.parentElement?.closest(widgets) ?? null
  const upright = grid ? here !== there : widget ? widget.matches(vertical) && !widget.matches('[aria-orientation=horizontal]')
    : !!focused.closest(vertical + ',[role=combobox],[aria-haspopup]')
  // Native radio buttons go round, and what opens a list stands outside it.
  const earlier = !focused.matches('input,[aria-haspopup],[role=combobox]') && !!(wanted.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING)
  const leftwards = earlier !== (getStyle(from).direction === 'rtl')
  return { arrows: upright ? earlier ? 'ArrowUp' : 'ArrowDown' : leftwards ? 'ArrowLeft' : 'ArrowRight', ...(grid && { grid }) }
}

export function positionFor(selector?: string): Position {
  const focused = active()
  const wanted = selector === undefined ? null : target(selector)
  const pointed = descendant(focused)
  const stops = tabElements()
  const hint = exitHint(focused)
  // With an option pointed out, the keys belong to the option and no longer to the text.
  const textEntry = !!focused && isTextEntry(focused) && !(pointed && pointed === wanted)
  return {
    active: focused && selectorFor(focused), ...(pointed && { current: selectorFor(pointed) }),
    reached: !!wanted && reaches(focused, wanted), segmented: segmented(focused), textEntry,
    ...(focused && wanted && arrowKeys(focused, wanted) && direction(focused, pointed ?? focused, wanted)),
    exitHint: !!hint, ...(textEntry && hint && /\btab\b/i.test(hint) && { escapeFirst: true }), stops: stops.map(selectorFor),
    expected: !!wanted && stops.some((stop) => reaches(stop, wanted) || arrowKeys(stop, wanted)),
  }
}

function focusStyle(element: Element) {
  // A visually hidden native field has to show its focus on the label.
  const shown = visuallyHidden(element) && 'labels' in element && element.labels instanceof NodeList
    ? [...element.labels as NodeListOf<Element>] : [element]
  return shown.map((node) => {
    const style = getStyle(node)
    return {
      outlined: style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) > 0,
      rest: [style.boxShadow, style.borderColor, style.backgroundColor, ...(node === element ? [] : [style.outlineColor])].join('|'),
    }
  })
}

/** Moves focus the way a key press would, and reports whether the visitor can see where it went. */
export function focusWithIndicator(element: HTMLElement): boolean {
  const before = focusStyle(element)
  nativeFocus.call(element, { preventScroll: true })
  if (document.activeElement !== element) return true
  const after = focusStyle(element)
  if (after.some((entry, index) => entry.outlined || entry.rest !== before[index]?.rest)) return true
  return !(element.matches(':focus-visible') || /(?:^|;)\s*outline\s*:\s*(?:none|0)/i.test(element.getAttribute('style') ?? ''))
}

function pressTab(log: WalkLog): boolean {
  finishTransitions()
  const origin = active()
  const nodes = tabElements()
  const next = nodes[(origin ? nodes.indexOf(origin as HTMLElement) : -1) + 1]
  if (segmented(origin)) log.keys += 3
  const from = origin ?? document.body
  const allowed = keyEvent(from, 'keydown', 'Tab')
  if (allowed && active() === origin) {
    if (!next) (origin as HTMLElement | null)?.blur()
    else if (!focusWithIndicator(next)) log.hidden.add(selectorFor(next))
  }
  keyEvent(document.activeElement ?? from, 'keyup', 'Tab')
  return !allowed
}

export function closeModal(element: Element) {
  const dialog = element.closest('dialog:modal')
  if (!(dialog instanceof HTMLDialogElement)) return
  if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close()
}

function pressEscape() {
  const origin = active() ?? document.body
  if (keyEvent(origin, 'keydown', 'Escape')) closeModal(origin)
  keyEvent(origin, 'keyup', 'Escape')
}

function pressArrow(key: ArrowKey, log: WalkLog) {
  const focused = active()
  if (!focused) return
  const allowed = keyEvent(focused, 'keydown', key)
  if (allowed && focused instanceof HTMLInputElement && focused.type === 'radio') {
    const group = [...selectAll('input[type=radio]')].filter((node): node is HTMLInputElement => node instanceof HTMLInputElement
      && node.name === focused.name && node.form === focused.form && !node.disabled && rendered(node))
    const next = group[(group.indexOf(focused) + 1) % group.length]
    if (!focusWithIndicator(next)) log.hidden.add(selectorFor(next))
    click.call(next)
  }
  keyEvent(document.activeElement ?? focused, 'keyup', key)
}

/** The shared walk with events inside the page. cli/browser.ts drives the same walk with a real keyboard. */
export const walkTo = (selector: string, log: WalkLog): Promise<boolean> => walkToControl({
  position: async () => positionFor(selector),
  tab: async () => pressTab(log),
  escape: async () => pressEscape(),
  arrow: async (key) => pressArrow(key, log),
  restart: async () => {},
}, log)
