import { defaultTreeAdapter, parse } from 'parse5'
import type { DefaultTreeAdapterTypes } from 'parse5'
import type { Issue } from './contracts'
import { findElement } from './page/html'

// Match within a branch that exists in both versions so a newly inserted child cannot inherit an unrelated finding.
export function additionalAxeViolations(before: Issue[], after: Issue[], original: string, candidate: string): Issue[] {
  const previous = before.filter((issue) => issue.rule)
  const current = after.filter((issue) => issue.rule)
  const unchanged = (old: Issue, next: Issue) => old.rule === next.rule && old.selector === next.selector
  const moved = previous.filter((old) => !current.some((next) => unchanged(old, next)))
  type Document = DefaultTreeAdapterTypes.Document
  let documents: [Document, Document] | undefined
  function contains(html: Document, ancestor: string, child: string): boolean {
    const parent = findElement(html, ancestor)
    if (!parent) return false
    for (let element = findElement(html, child); element; ) {
      const next = element.parentNode
      if (!next || !defaultTreeAdapter.isElementNode(next)) return false
      if (next === parent) return true
      element = next
    }
    return false
  }
  return current.filter((next) => !previous.some((old) => unchanged(old, next)) && !moved.some((old) => {
    if (old.rule !== next.rule) return false
    if (old.ancestors && next.ancestors && !old.ancestors.includes(next.selector) && !next.ancestors.includes(old.selector)) {
      return false
    }
    documents ??= [parse(original), parse(candidate)]
    const [originalDocument, candidateDocument] = documents
    return (contains(originalDocument, old.selector, next.selector) && contains(candidateDocument, old.selector, next.selector))
      || (contains(originalDocument, next.selector, old.selector) && contains(candidateDocument, next.selector, old.selector))
  }))
}
