import { parse } from 'parse5'
import { inputHtml } from './contracts'
import type { editsSchema } from './contracts'
import type { z } from 'zod'
import { elements, nodeText } from './page/html'

function executableContent(html: string) {
  return elements(parse(html)).flatMap((node) => {
    const attrs = node.attrs.filter(({ name }) => name.startsWith('on') ||
      ['href', 'src', 'srcset', 'srcdoc', 'action', 'formaction', 'data', 'http-equiv', 'nonce'].includes(name))
    const active = ['script', 'iframe', 'embed', 'object', 'base', 'style', 'link', 'meta'].includes(node.tagName)
    // Keep the DOM skeleton, identifiers and network/execution boundaries intact.
    const stable = node.attrs.filter(({ name }) => ['id', 'hidden', 'disabled', 'inert', 'type', 'name'].includes(name))
    return [JSON.stringify([node.tagName, stable, active ? node.attrs : attrs, active && nodeText(node)])]
  })
}

// All offsets refer to the unmodified input. Never interpret replacement tokens or
// let an earlier edit create a match for a later one.
export function applyEdits(html: string, edits: z.infer<typeof editsSchema>['edits']): string | undefined {
  const ranges = edits.map(({ find, replace }) => {
    const start = html.indexOf(find)
    if (start < 0 || start !== html.lastIndexOf(find) || find === replace || find === html) return
    return { start, end: start + find.length, replace }
  })
  if (ranges.some((range) => !range)) return
  let after = html
  let boundary = html.length
  for (const range of ranges.filter((range) => !!range).sort((a, b) => b.start - a.start)) {
    if (range.end > boundary) return
    after = after.slice(0, range.start) + range.replace + after.slice(range.end)
    boundary = range.start
  }
  if (after === html || !inputHtml.safeParse(after).success) return
  if (JSON.stringify(executableContent(html)) !== JSON.stringify(executableContent(after))) return
  return after
}
