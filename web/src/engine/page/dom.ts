import { idSelector } from '../selector'

const query = document.querySelector.bind(document)
const queryAll = document.querySelectorAll.bind(document)
const byId = document.getElementById.bind(document)

export function selectorFor(element: Element): string {
  const id = element.getAttribute('id')
  if (id) {
    const selector = idSelector(id)
    if (queryAll(selector).length === 1) return selector
  }
  if (!element.parentElement) return element.localName
  const siblings = [...element.parentElement.children].filter((sibling) => sibling.localName === element.localName)
  return selectorForPath(element.parentElement) + ' > ' + element.localName + ':nth-of-type(' + (siblings.indexOf(element) + 1) + ')'
}

function selectorForPath(element: Element): string {
  if (!element.parentElement) return element.localName
  const siblings = [...element.parentElement.children].filter((sibling) => sibling.localName === element.localName)
  return selectorForPath(element.parentElement) + ' > ' + element.localName + ':nth-of-type(' + (siblings.indexOf(element) + 1) + ')'
}

export function target(selector: string): HTMLElement | null {
  try {
    const element = query(selector)
    return element instanceof HTMLElement ? element : null
  } catch {
    return null
  }
}

/** The text a visitor sees, with a space where the page starts a new line. */
function wording(element: Element): string {
  if (!element.childElementCount) return element.textContent ?? ''
  return Array.from(element.childNodes, (node) => {
    if (!(node instanceof Element)) return node.nodeType === Node.TEXT_NODE ? node.textContent ?? '' : ''
    return getComputedStyle(node).display === 'inline' ? wording(node) : ' ' + wording(node) + ' '
  }).join('')
}

export function caption(element: Element): string {
  const references = element.getAttribute('aria-labelledby')?.trim().split(/\s+/) ?? []
  const labelled = references.map((id) => byId(id)?.textContent?.trim() ?? '').join(' ').trim()
  const labels = 'labels' in element && element.labels instanceof NodeList
    ? [...element.labels].map((label: Node) => label.textContent?.trim()).join(' ').trim() : ''
  return (labelled || element.getAttribute('aria-label') || labels || element.getAttribute('alt')
    || wording(element).trim() || element.getAttribute('placeholder') || element.getAttribute('name')
    || element.localName).replace(/\s+/g, ' ').slice(0, 180)
}

export function ancestorSelectors(element: Element): string[] {
  const result: string[] = []
  for (let parent = element.parentElement; parent; parent = parent.parentElement) result.push(selectorFor(parent))
  return result
}

export function describe(element: Element): string {
  const label = element.matches('html,body') ? document.title || 'Document' : caption(element)
  const dialog = element.closest('dialog,[role=dialog]')
  return dialog && dialog !== element ? label + ' in dialog "' + caption(dialog) + '"' : label
}
