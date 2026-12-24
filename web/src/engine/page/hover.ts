import { hoverParts, splitTopLevel } from '../hover'
import type { Issue, ManualCheck } from '../contracts'
import { caption, describe, selectorFor } from './dom'
import { hasHoverHandler, hasMouseHandler, hoverMarker, mouseEnter } from './effects'
import { finishTransitions } from './timing'
import { rendered, visible } from './visibility'

const focus = HTMLElement.prototype.focus
const blur = HTMLElement.prototype.blur
const controls = 'a[href],button:not(:disabled),input:not(:disabled,[type=hidden]),select:not(:disabled),textarea:not(:disabled),[tabindex],[role=menuitem],[role=button],[onclick]'
const disclosure = ['display', 'visibility', 'opacity', 'height', 'max-height', 'width', 'max-width', 'transform', 'translate',
  'scale', 'clip', 'clip-path', 'left', 'right', 'top', 'bottom', 'overflow', 'grid-template-rows', 'content-visibility']

interface HoverRule { selector: string; simulated: string; triggers: string[]; declarations: string; media?: string }
interface Collected { rules: HoverRule[]; unclear: string[] }
let collected: Collected | undefined

/** Reads every hover rule once and lets a marker attribute stand in for the real pointer. */
function hoverRules(): Collected {
  if (collected) return collected
  const rules: HoverRule[] = []
  const unclear: string[] = []
  const reveals = (style: CSSStyleDeclaration) => disclosure.some((name) => style.getPropertyValue(name))
  const read = (list: CSSRuleList, media?: string) => {
    for (const rule of list) {
      if (rule instanceof CSSMediaRule) {
        if (matchMedia(rule.conditionText).matches) read(rule.cssRules, media ? media + ' and ' + rule.conditionText : rule.conditionText)
      } else if (rule instanceof CSSStyleRule) {
        if (rule.cssRules?.length && rule.cssText.includes(':hover') && !rule.selectorText.includes(':hover')) unclear.push(rule.selectorText)
        if (!rule.selectorText.includes(':hover')) continue
        const original = rule.selectorText
        const parts = splitTopLevel(original, /,/).map(({ text }) => text.trim()).filter((text) => text.includes(':hover'))
        const triggers = parts.map(hoverParts)
        if (triggers.some((entry) => !entry)) {
          if (reveals(rule.style)) unclear.push(original)
          continue
        }
        const simulated = parts.map((text) => text.replace(':hover', '[' + hoverMarker + ']')).join(', ')
        rules.push({ selector: parts.join(', '), simulated, triggers: triggers.map((entry) => entry!.trigger),
          declarations: rule.style.cssText, ...(media && { media }) })
        rule.selectorText = original + ', ' + simulated
      } else if ('cssRules' in rule) read((rule as CSSGroupingRule).cssRules, media)
    }
  }
  for (const sheet of document.styleSheets) {
    if (sheet.ownerNode instanceof HTMLStyleElement) try { read(sheet.cssRules) } catch { unclear.push('style sheet') }
  }
  return collected = { rules, unclear }
}

export function clearHover() {
  for (const element of document.querySelectorAll('[' + hoverMarker + ']')) element.removeAttribute(hoverMarker)
  finishTransitions()
}

function hover(element: Element) {
  clearHover()
  for (let node: Element | null = element; node; node = node.parentElement) node.setAttribute(hoverMarker, '')
  finishTransitions()
}

function matching(selector: string): HTMLElement[] {
  try { return [...document.querySelectorAll<HTMLElement>(selector)].filter((element) => element instanceof HTMLElement) } catch { return [] }
}

/** Finds what a mouse visitor would point at to make a hidden control appear, and leaves it hovered. */
export function revealByHover(hidden: HTMLElement, stylesOnly = false): HTMLElement | undefined {
  const candidates = [...new Set(hoverRules().rules.flatMap((rule) => rule.triggers.flatMap(matching)))].filter(visible).slice(0, 60)
  for (const trigger of candidates.sort((left, right) => Number(right.contains(hidden)) - Number(left.contains(hidden)))) {
    hover(trigger)
    if (visible(hidden)) return trigger
  }
  clearHover()
  if (stylesOnly) return
  const scripted = [...document.querySelectorAll<HTMLElement>('body *')].filter((element) => element instanceof HTMLElement && hasHoverHandler(element) && visible(element))
  for (const trigger of scripted.sort((left, right) => Number(right.contains(hidden)) - Number(left.contains(hidden))).slice(0, 12)) {
    mouseEnter(trigger)
    if (visible(hidden)) return trigger
  }
}

const name = (trigger: HTMLElement, revealed: Element[]) => trigger.getAttribute('aria-label') || [...trigger.childNodes]
  .filter((node) => !(node instanceof Element && revealed.some((item) => node.contains(item))))
  .map((node) => node.textContent ?? '').join(' ').replace(/\s+/g, ' ').trim().slice(0, 180) || describe(trigger)

/** True when focus alone already shows the content, for example through an existing `:focus-within` rule. */
function shownByFocus(trigger: HTMLElement, revealed: HTMLElement[]): { shown: boolean; focusable: boolean } {
  const previous = document.activeElement
  const stops = [trigger, ...trigger.querySelectorAll<HTMLElement>(controls)].filter((element) => element.tabIndex >= 0 && visible(element))
  let shown = false
  for (const stop of [...stops.slice(0, 3), ...revealed.filter(rendered).slice(0, 1)]) {
    focus.call(stop, { preventScroll: true })
    finishTransitions()
    if (document.activeElement === stop && revealed.some(visible)) { shown = true; break }
  }
  if (previous instanceof HTMLElement && previous !== document.body) focus.call(previous, { preventScroll: true })
  else if (document.activeElement instanceof HTMLElement) blur.call(document.activeElement)
  finishTransitions()
  return { shown, focusable: stops.length > 0 }
}

const triggerLimit = 24

/** Also returns the controls found inside hover areas, so that each of them can be tried on its own. */
export function hoverIssues(uncertain: ManualCheck[]): { issues: Issue[]; controls: HTMLElement[] } {
  const { rules, unclear } = hoverRules()
  const findings: Issue[] = []
  const found = new Set<HTMLElement>()
  const note = (description: string, selector?: string) => {
    if (!uncertain.some((check) => check.code === 'hover-rule' && check.selector === selector)) {
      uncertain.push({ reason: 'uncertain', code: 'hover-rule', description, ...(selector && { selector }) })
    }
  }
  if (unclear.length) note('A hover style could not be read automatically: ' + unclear[0].slice(0, 160))
  const triggers = [...new Set(rules.filter((rule) => disclosure.some((property) => new RegExp('(?:^|;)\\s*' + property + '\\s*:').test(rule.declarations)))
    .flatMap((rule) => rule.triggers.flatMap(matching)))].filter(visible)
  if (triggers.length > triggerLimit) note('Only the first ' + triggerLimit + ' of ' + triggers.length + ' hover areas were tried.')
  const hiddenControls = [...document.querySelectorAll<HTMLElement>('body *')].filter((element) => element instanceof HTMLElement
    && (element.matches(controls) || hasMouseHandler(element)) && !visible(element))
  const hiddenText = [...document.querySelectorAll<HTMLElement>('body *:not(script,style,template,option)')].filter((element) => element instanceof HTMLElement
    && [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && /[\p{L}\p{N}]/u.test(node.textContent ?? '')) && !visible(element))
  if (!hiddenControls.length && !hiddenText.length) return { issues: findings, controls: [] }
  for (const trigger of triggers.slice(0, triggerLimit)) {
    hover(trigger)
    const revealed = hiddenControls.filter(visible)
    const words = revealed.length ? [] : hiddenText.filter(visible)
    const shown = [...revealed, ...words]
    const taking = rules.filter((rule) => shown.length && matching(rule.simulated).some((subject) => shown.some((item) => subject.contains(item))))
    clearHover()
    if (!shown.length) continue
    for (const control of revealed) found.add(control)
    const keyboard = shownByFocus(trigger, shown)
    if (keyboard.shown) continue
    // An inner trigger inside an outer one reveals the same content. Report the element the rule names.
    if (!taking.some((rule) => rule.triggers.some((selector) => matching(selector).includes(trigger)))) continue
    if (!revealed.length) {
      note('Text appears only while the mouse points at "' + name(trigger, shown).slice(0, 80) + '".', selectorFor(trigger))
      continue
    }
    findings.push({
      selector: selectorFor(trigger), kind: 'hover-menu', description: name(trigger, revealed) || caption(trigger),
      evidence: 'Hover exposes controls that stay hidden when the trigger receives focus.', wcag: ['2.1.1'],
      hoverRepair: {
        selector: taking[0].selector, declarations: taking[0].declarations, focusable: keyboard.focusable,
        rules: taking.map(({ selector, declarations, media }) => ({ selector, declarations, ...(media && { media }) })),
      },
    })
  }
  return { issues: findings, controls: [...found] }
}
