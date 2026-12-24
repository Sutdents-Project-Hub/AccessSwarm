import { revealDeclaration, simpleHoverSelector } from '../hover'
import type { Issue } from '../contracts'
import { describe, selectorFor } from './dom'

const focus = HTMLElement.prototype.focus
const blur = HTMLElement.prototype.blur
const style = getComputedStyle.bind(window)
const visible = (element: Element) => element.getClientRects().length > 0
  && style(element).visibility === 'visible'
  && !element.closest('[inert]')
const interactive = 'a[href],button:not(:disabled),input:not(:disabled,[type=hidden]),select:not(:disabled),textarea:not(:disabled)'

export function hoverIssues(): Issue[] {
  const findings: Issue[] = []
  const marker = 'data-accessswarm-hover-probe'
  let tried = 0
  for (const sheet of document.styleSheets) {
    if (!(sheet.ownerNode instanceof HTMLStyleElement)) continue
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSStyleRule)) continue
      const match = simpleHoverSelector.exec(rule.selectorText)
      if (!match) continue
      const declarations = ['display', 'visibility'].flatMap((name) => {
        const value = rule.style.getPropertyValue(name).trim()
        if (!value) return []
        const important = rule.style.getPropertyPriority(name) === 'important'
        return [name + ': ' + value + (important ? ' !important' : '') + ';']
      }).join(' ')
      if (!revealDeclaration.test(declarations)) continue
      for (const element of document.querySelectorAll(match[1])) {
        if (!(element instanceof HTMLElement) || !visible(element)) continue
        if (++tried > 12) return findings
        const menu = element.querySelector(match[2])
        if (!menu) continue
        const controls = [...menu.querySelectorAll(interactive)]
        if (!controls.length || controls.some(visible)) continue
        const original = rule.selectorText
        let revealed: boolean
        try {
          element.setAttribute(marker, '')
          rule.selectorText = original.replace(':hover', '[' + marker + ']')
          revealed = controls.some(visible)
        } finally {
          rule.selectorText = original
          element.removeAttribute(marker)
        }
        if (!revealed) continue
        const previous = document.activeElement
        focus.call(element, { preventScroll: true })
        const keyboardVisible = document.activeElement === element && controls.some(visible)
        if (previous instanceof HTMLElement && previous !== document.body) focus.call(previous, { preventScroll: true })
        else if (document.activeElement === element) blur.call(element)
        if (keyboardVisible) continue
        findings.push({
          selector: selectorFor(element), kind: 'hover-menu',
          description: element.getAttribute('aria-label') || [...element.childNodes]
            .filter((node) => node !== menu && !(node instanceof Element && node.contains(menu)))
            .map((node) => node.textContent ?? '').join(' ').replace(/\s+/g, ' ').trim().slice(0, 180) || describe(element),
          evidence: 'Hover exposes controls that stay hidden when the trigger receives focus.',
          wcag: ['2.1.1'],
          hoverRepair: { selector: original, declarations },
        })
      }
    }
  }
  return findings
}
