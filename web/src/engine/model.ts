import { parse } from 'parse5'
import { inputHtml, maxProposalBytes } from './contracts'
import type { editsSchema } from './contracts'
import type { z } from 'zod'
import { attr, elements, findElement, nodeText } from './page/html'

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

const bytes = (text: string) => new TextEncoder().encode(text).length
/** Encoded photos say nothing in text form and would fill the whole request. Drawings written as text stay readable. */
const photo = /data:[\w/+.-]+;base64,[\w+/=%-]{64,}/g

/**
 * The part of the page a model gets to see: all of a short page, otherwise what surrounds the element.
 * Edits are matched against the full page, so an excerpt never limits or loosens that check.
 */
export function excerpt(html: string, selector: string): string | undefined {
  const text = html.replace(photo, (data) => data.slice(0, data.indexOf(',') + 1) + '...')
  if (bytes(text) <= maxProposalBytes) return text
  const place = findElement(parse(text, { sourceCodeLocationInfo: true }), selector)?.sourceCodeLocation
  if (!place) return
  // More of the page after the element than before it: captions and results usually follow.
  const cut = (size: number) => {
    const from = Math.max(0, place.startOffset - Math.floor(size / 3))
    const to = Math.min(text.length, from + size)
    // Whole tags only, and never past the element itself.
    const start = from && text.indexOf('<', from)
    const end = to === text.length ? to : text.lastIndexOf('>', to) + 1
    return end > place.startOffset ? text.slice(start, end) : ''
  }
  // Characters outside ASCII take up to four bytes.
  for (let size = maxProposalBytes; size >= maxProposalBytes / 4; size = Math.floor(size * 0.8)) {
    const part = cut(size)
    if (part && bytes(part) <= maxProposalBytes) return part
  }
}

const spoken = ['alt', 'aria-label', 'aria-description', 'aria-roledescription', 'aria-valuetext', 'aria-placeholder']
/**
 * Words for assistive technology that a model added or changed. Code cannot tell whether they are true, so a person has to.
 * An empty entry means that a picture was marked as decoration.
 */
export function wordsAdded(before: string, after: string): string[] {
  const read = (html: string) => elements(parse(html)).flatMap((element) =>
    spoken.flatMap((name) => { const value = attr(element, name); return value === undefined ? [] : [name + '=' + value] }))
  const old = read(before)
  return read(after).filter((entry) => {
    const at = old.indexOf(entry)
    if (at >= 0) old.splice(at, 1)
    return at < 0
  }).map((entry) => entry.slice(entry.indexOf('=') + 1).trim())
}
