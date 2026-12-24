import type { Issue, ManualCheck } from '../contracts'
import { describe, selectorFor } from './dom'
import { mouseClick, settle, userEffectWindowMs } from './effects'

const visible = (node: Element) => !!node.getClientRects().length && getComputedStyle(node).visibility === 'visible'
const live = '[role=alert],[role=status],[role=log],output,[aria-live=polite],[aria-live=assertive]'

function finding(node: Element, kind: Issue['kind'], evidence: string, ...wcag: string[]): Issue {
  return { kind, selector: selectorFor(node), description: describe(node), evidence, wcag }
}

export function presentationIssues(): Issue[] {
  const issues: Issue[] = []
  const small = new Set<Element>()
  const groups = new Map<string, { node: Element; colour: string }[]>()
  for (const node of document.querySelectorAll('body *:not(script,style,svg,option)')) {
    if (!visible(node)) continue
    const text = node.textContent?.trim() ?? ''
    const style = getComputedStyle(node)
    if (text && Number.parseFloat(style.fontSize) < 12
      && [...node.childNodes].some((child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim())) {
      // Attribute inherited small print to its container once, including mixed inline markup.
      let owner = node
      while (owner.parentElement && owner.parentElement !== document.body
        && getComputedStyle(owner.parentElement).fontSize === style.fontSize) owner = owner.parentElement
      if (!small.has(owner)) {
        small.add(owner)
        issues.push(finding(owner, 'very-small-text', 'Rendered text is smaller than 12 CSS pixels.'))
      }
    }
    if (/[\p{L}\p{N}]/u.test(text) || node.children.length || node.matches('input,button,img,svg,[aria-hidden=true]')) continue
    const pseudo = getComputedStyle(node, '::before')
    const paint = pseudo.content === '""' ? pseudo : style
    const colour = paint.backgroundColor
    const width = Number.parseFloat(paint.width)
    const height = Number.parseFloat(paint.height)
    if (!width || !height || Math.max(width, height) > 32 || colour === 'rgba(0, 0, 0, 0)') continue
    const group = node.closest('tr,li')?.parentElement ?? node.parentElement
    if (!group) continue
    const key = [selectorFor(group), node.localName, node.closest('td')?.cellIndex, width, height].join('|')
    const entries = groups.get(key) ?? []
    entries.push({ node, colour })
    groups.set(key, entries)
  }
  for (const entries of groups.values()) {
    const different = new Set(entries.map((entry) => entry.colour)).size > 1
    for (const { node } of entries) {
      const label = node.getAttribute('title')?.trim() || node.getAttribute('aria-label')?.trim()
      if (!different && !label) continue
      if (label && node.parentElement?.textContent?.includes(label)) continue
      if (!label && node.parentElement?.textContent?.trim()) continue
      issues.push(finding(node, 'colour-only-status', different
        ? 'Matching small indicators use different colours with no visible state label.'
        : 'A small colour indicator has a non-visible label only.', '1.4.1'))
    }
  }
  return issues
}

// Run last, on the disposable inspection frame. Never submit to the network.
export async function validationIssues(uncertain: ManualCheck[], user: boolean): Promise<Issue[]> {
  const issues: Issue[] = []
  for (const form of [...document.forms].slice(0, 8)) {
    const submit = [...form.elements].find((node) => node instanceof HTMLElement
      && node.matches('button:not([type]),button[type=submit],input[type=submit]') && !node.matches(':disabled') && visible(node))
    if (!(submit instanceof HTMLElement)) continue
    const invalid = form.matches(':invalid')
    const empty = [...form.elements].some((field) => (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)
      && !field.value && visible(field))
    if (!invalid && !empty) continue
    const messages = () => [...document.querySelectorAll('p,div,span,small,li,strong,section,aside')]
      .filter((node) => !node.closest(live + ',button,label') && !node.querySelector('button,input,textarea,select,form'))
    const initial = new Map(messages().map((node) => [node, visible(node) ? node.textContent?.trim() : '']))
    mouseClick(submit)
    await settle(user ? userEffectWindowMs : 0)
    const revealed = messages().filter((node) => !initial.get(node) && visible(node) && node.textContent?.trim()
      && node.textContent.length <= 512 && !node.contains(document.activeElement) && !node.querySelector(live))
    for (const node of revealed) {
      if (revealed.some((container) => container !== node && container.contains(node))) continue
      const associated = form.contains(node) || [...form.elements].some((field) => node.id &&
        field.getAttribute('aria-describedby')?.split(/\s+/).includes(node.id))
      if ((invalid || form.noValidate) && associated && initial.has(node)) {
        issues.push(finding(node, 'silent-error', 'Submitting an incomplete form revealed a message outside a live region.', '4.1.3'))
      } else {
        uncertain.push({ selector: selectorFor(node), description: 'Check whether this submission message needs an announcement.', reason: 'uncertain' })
      }
    }
  }
  return issues
}
