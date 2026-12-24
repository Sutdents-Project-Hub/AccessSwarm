import type { Control, Issue } from '../contracts'
import { splitTopLevel } from '../hover'
import { idSelector } from '../selector'
import { selectorFor } from './dom'
import { readable, rendered } from './visibility'

const getStyle = getComputedStyle.bind(window)
const fields = 'input:not([type=hidden]),select,textarea,button,a[href],[contenteditable]'
const letters = /\p{L}/u
const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim()

/**
 * Looks for the words a sighted visitor would read as the name of this field: right before it,
 * before its wrapper, or in the matching table header. Headings and long sentences are left alone.
 */
export function nearbyText(field: Element): NonNullable<Issue['nearbyText']> | undefined {
  const after = field.matches('input:is([type=checkbox],[type=radio])')
  const step = (node: Node) => after ? node.nextSibling : node.previousSibling
  const fits = (text: string) => letters.test(text) && text.length <= 60 && !/[。.!?！？]$/.test(text)
  const usable = (element: Element) => !element.matches('h1,h2,h3,h4,h5,h6,script,style,template,small')
    && !element.matches(fields) && !element.querySelector(fields) && !(element instanceof HTMLLabelElement && element.control)
    && !element.matches('[role=alert],[role=status],[aria-live]') && readable(element)
  let scope: Element = field
  for (let depth = 0; depth < 3; depth++) {
    const parent = scope.parentElement
    if (!parent || parent.matches('form,fieldset,section,main,body') && depth > 0) break
    for (let node = step(scope); node; node = step(node)) {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = clean(node.textContent)
        if (!text) continue
        return fits(text) ? { selector: selectorFor(parent), text, bare: true } : undefined
      }
      if (!(node instanceof Element) || node.matches('br') || !rendered(node)) continue
      const text = clean(node.textContent)
      if (!text) continue
      return usable(node) && fits(text) ? { selector: selectorFor(node), text } : undefined
    }
    if (parent instanceof HTMLTableCellElement) {
      const row = parent.parentElement
      const cells = row instanceof HTMLTableRowElement ? [...row.cells] : []
      const beside = cells.slice(0, parent.cellIndex).reverse().find((cell) => clean(cell.textContent))
      const header = parent.closest('table')?.tHead?.rows[0]?.cells[parent.cellIndex]
      for (const cell of [beside, header]) {
        if (cell && usable(cell) && fits(clean(cell.textContent))) return { selector: selectorFor(cell), text: clean(cell.textContent) }
      }
      return
    }
    // A wrapper with several fields does not say which one its text belongs to.
    if (parent.querySelectorAll(fields).length > 1) return
    scope = parent
  }
}

const normalise = (selector: string) => selector.replace(/["']/g, '').replace(/\s*([>+~,])\s*/g, '$1').replace(/\s+/g, ' ').trim()

function specificity(selector: string): number {
  const text = selector.replace(/:where\([^)]*\)/g, '').replace(/\\./g, '_')
  const count = (pattern: RegExp) => (text.match(pattern) ?? []).length
  return count(/#[\w-]+/g) * 10_000 + count(/\.[\w-]+|\[[^\]]*\]|(?<!:):(?!is\b|not\b|has\b)[\w-]+/g) * 100
    + count(/(?:^|[\s>+~(])[a-z][\w-]*/gi) + count(/::[\w-]+/g)
}

/** The rule that sets this element's own text colour, so that a repair can correct it where it is written. */
export function colourRule(element: Element): NonNullable<Issue['contrast']>['rule'] | undefined {
  if (element instanceof HTMLElement && element.style.color) return
  let best: { weight: number; value: NonNullable<NonNullable<Issue['contrast']>['rule']> } | undefined
  const sheets = [...document.querySelectorAll('style')]
  sheets.forEach((node, sheet) => {
    const seen = new Map<string, number>()
    const read = (rules: CSSRuleList) => {
      for (const rule of rules) {
        if (rule instanceof CSSStyleRule) {
          const colour = rule.style.getPropertyValue('color')
          if (!colour) continue
          const selector = normalise(rule.selectorText)
          const index = seen.get(selector) ?? 0
          seen.set(selector, index + 1)
          const matches = splitTopLevel(rule.selectorText, /,/).map(({ text }) => text.trim())
            .filter((text) => { try { return element.matches(text) } catch { return false } })
          if (!matches.length) continue
          const weight = Math.max(...matches.map(specificity)) + (rule.style.getPropertyPriority('color') ? 1e9 : 0)
          if (!best || weight >= best.weight) best = { weight, value: { sheet, index, selector } }
        } else if (rule instanceof CSSMediaRule) {
          if (matchMedia(rule.conditionText).matches) read(rule.cssRules)
        } else if (rule instanceof CSSGroupingRule) read(rule.cssRules)
      }
    }
    if (node.sheet) read(node.sheet.cssRules)
  })
  return best?.value
}

/** A class or data attribute under a fixed ancestor whose matches all react to the mouse. */
export function repeatablePattern(element: Element, reacts: (node: Element) => boolean): string | undefined {
  let anchor = ''
  for (let node = element.parentElement; node && node !== document.documentElement; node = node.parentElement) {
    if (node.id && document.querySelectorAll(idSelector(node.id)).length === 1) { anchor = idSelector(node.id); break }
  }
  if (!anchor) return
  const parts = [...[...element.classList].map((name) => '.' + CSS.escape(name)),
    ...[...element.attributes].filter(({ name }) => name.startsWith('data-') && !name.startsWith('data-accessswarm')).map(({ name }) => '[' + name + ']')]
  const options = parts.flatMap((part) => {
    const nodes = [...document.querySelectorAll(anchor + ' ' + part)]
    return nodes.length <= 60 && nodes.every((node) => node.localName === element.localName && reacts(node)) ? [{ part, count: nodes.length }] : []
  })
  const best = options.sort((left, right) => right.count - left.count)[0]
  return best && anchor + ' ' + best.part
}

const textTypes = ['text', 'search', 'url', 'tel', 'email', 'password', 'number']
export function isTextEntry(element: Element): boolean {
  if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
    return !element.readOnly && (element instanceof HTMLTextAreaElement || textTypes.includes(element.type))
  }
  return element instanceof HTMLElement && element.isContentEditable
}

/** What a field accepts, so that a sample answer fits it. */
export function fieldLimits(element: Element): Pick<Control, 'maxLength' | 'min' | 'max' | 'numeric' | 'textEntry'> {
  if (!isTextEntry(element)) return element instanceof HTMLInputElement ? { ...(element.min && { min: element.min }), ...(element.max && { max: element.max }) } : {}
  const pattern = element.getAttribute('pattern') ?? ''
  const numeric = /numeric|decimal|tel/.test(element.getAttribute('inputmode') ?? '') || /^\^?(?:\\d|\[0-9\])/.test(pattern)
  const maxLength = 'maxLength' in element && typeof element.maxLength === 'number' && element.maxLength >= 0 ? element.maxLength : undefined
  return {
    textEntry: true, ...(numeric && { numeric }), ...(maxLength !== undefined && { maxLength }),
    ...(element instanceof HTMLInputElement && element.min && { min: element.min }), ...(element instanceof HTMLInputElement && element.max && { max: element.max }),
  }
}

const stateStyles = ['color', 'backgroundColor', 'borderTopColor', 'borderBottomColor', 'fontWeight', 'textDecorationLine', 'opacity'] as const
export function stateStyle(element: Element): Record<string, string> {
  for (const animation of element.getAnimations()) if (animation instanceof CSSTransition) animation.finish()
  const style = getStyle(element)
  return Object.fromEntries(stateStyles.map((name) => [name, style[name]]))
}
