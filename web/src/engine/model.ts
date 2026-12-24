import { parse } from 'parse5'
import { inputHtml } from './contracts'
import type { editsSchema } from './contracts'
import type { z } from 'zod'
import { elements, nodeText } from './page/html'

const linking = ['href', 'src', 'srcset', 'imagesrcset', 'srcdoc', 'action', 'formaction', 'data', 'http-equiv', 'nonce', 'ping', 'background',
  'poster', 'manifest', 'codebase', 'archive', 'cite', 'longdesc', 'profile', 'usemap', 'attributionsrc', 'target', 'download', 'xlink:href', 'is']
// What visitors read or send stays the author's own. Repairs may add names for assistive technology.
const content = ['id', 'hidden', 'disabled', 'inert', 'type', 'name', 'value', 'placeholder', 'title', 'maxlength', 'min', 'max', 'pattern', 'contenteditable', 'open', 'checked', 'selected']
/** Styles that could load something or hide the author's words. CSS escapes and comments can disguise either. */
const riskyStyle = /url|image|src\s*\(|@import|\\|\/\*|content\s*:|display\s*:\s*none|visibility|opacity|clip|font-size\s*:\s*0/i

function protectedContent(html: string) {
  const nodes = elements(parse(html))
  return [nodeText(parse(html)), ...nodes.map((node) => {
    const kept = node.attrs.filter(({ name, value }) => name.startsWith('on') || linking.includes(name) || content.includes(name)
      || (name === 'style' && riskyStyle.test(value)))
    const active = ['script', 'iframe', 'embed', 'object', 'base', 'style', 'link', 'meta'].includes(node.tagName)
    return JSON.stringify([node.tagName, active ? node.attrs : kept, active && nodeText(node)])
  })]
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
  if (JSON.stringify(protectedContent(html)) !== JSON.stringify(protectedContent(after))) return
  return after
}
