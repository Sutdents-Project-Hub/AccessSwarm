import { parse } from 'parse5'
import { inputHtml, maxProposalBytes } from './contracts'
import type { editsSchema } from './contracts'
import type { z } from 'zod'
import { attr, elements, findElement, nodeSelector, nodeText } from './page/html'
import type { ElementNode } from './page/html'
import { idSelector } from './selector'

const linking = ['href', 'src', 'srcset', 'imagesrcset', 'srcdoc', 'action', 'formaction', 'data', 'http-equiv', 'nonce', 'ping', 'background',
  'poster', 'manifest', 'codebase', 'archive', 'cite', 'longdesc', 'profile', 'usemap', 'attributionsrc', 'target', 'download', 'xlink:href', 'is']
// What visitors read or send stays the author's own. Repairs may add names for assistive technology.
const content = ['id', 'hidden', 'disabled', 'inert', 'type', 'name', 'value', 'placeholder', 'title', 'maxlength', 'min', 'max', 'pattern', 'contenteditable', 'open', 'checked', 'selected',
  // An element that is hidden or styled away passes a check without being repaired.
  'class', 'aria-hidden']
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
  return takesAway(html, after) ? undefined : after
}

/** Attributes that hold words for assistive technology, and those that borrow words from another element. */
const spoken = ['alt', 'aria-label', 'aria-description', 'aria-roledescription', 'aria-valuetext', 'aria-placeholder', 'aria-braillelabel', 'aria-brailleroledescription']
const borrowed = ['aria-labelledby', 'aria-describedby', 'aria-details', 'aria-errormessage']
const silent = /^(?:none|presentation)$/i

/** Edits keep every element, so the same position is the same element. */
function pairs(before: string, after: string): [ElementNode, ElementNode, ElementNode[]][] {
  const old = elements(parse(before))
  const now = elements(parse(after))
  return now.map((element, index) => [old[index], element, now])
}

/** Whether an edit removes a name, a role or a place in the Tab order that the author gave. */
function takesAway(before: string, after: string): boolean {
  return pairs(before, after).some(([old, now]) =>
    [...spoken, ...borrowed].some((name) => attr(old, name)?.trim() && !attr(now, name)?.trim())
    || (silent.test(attr(now, 'role')?.trim() ?? '') && attr(now, 'role') !== attr(old, 'role'))
    || (Number(attr(now, 'tabindex') ?? 0) < 0 && attr(now, 'tabindex') !== attr(old, 'tabindex')))
}

export interface AddedWords { selector: string; words: string }
/**
 * Words for assistive technology that a model added or changed, with the element that now carries them. Code cannot tell
 * whether they are true, so a person has to. Empty words mean that a picture was marked as decoration.
 */
export function wordsAdded(before: string, after: string): AddedWords[] {
  return pairs(before, after).flatMap(([old, now, all]) => {
    const id = attr(now, 'id')
    const selector = id && all.filter((element) => attr(element, 'id') === id).length === 1 ? idSelector(id) : nodeSelector(now)
    const changed = (name: string) => attr(now, name) !== undefined && attr(now, name) !== attr(old, name)
    const texts = [
      ...spoken.filter(changed).map((name) => ({ name, text: attr(now, name)!.trim() })),
      ...borrowed.filter(changed).map((name) => ({ name, text: attr(now, name)!.trim().split(/\s+/)
        .map((target) => { const found = all.find((element) => attr(element, 'id') === target); return found ? nodeText(found) : '' }).join(' ').trim() })),
      ...(changed('for') ? [{ name: 'for', text: nodeText(now) }] : []),
    ]
    return texts.filter(({ name, text }) => text || name === 'alt').map(({ text }) => ({ selector, words: text }))
  })
}

const bytes = (text: string) => new TextEncoder().encode(text).length
const address = /(=\s*)(data:[\w.+-]+\/[\w.+-]+[^\s>"']*)|data:[\w.+-]+\/[\w.+-]+[^"'()<>]*/gi
/** Encoded files say nothing in text form and may be private. Drawings written as text stay readable. */
function withoutFiles(html: string): string {
  const short = (data: string) => {
    const comma = data.indexOf(',')
    const drawing = /^data:image\/svg\+xml/i.test(data) && !/;\s*base64\s*$/i.test(data.slice(0, comma))
    return comma < 0 || drawing ? data : data.slice(0, comma + 1) + '...'
  }
  return html.replace(address, (match, equals?: string, bare?: string) => bare ? equals + short(bare) : short(match))
    // Encoded data without an address, such as a picture kept in a script.
    .replace(/[\w+/=-]{160,}/g, '...')
}

/**
 * The part of the page a model gets to see: all of a short page, otherwise the whole tags around the element.
 * Edits are matched against the full page, so an excerpt never limits or loosens that check.
 */
export function excerpt(html: string, selector: string): string | undefined {
  const text = withoutFiles(html)
  if (bytes(text) <= maxProposalBytes) return text
  const document = parse(text, { sourceCodeLocationInfo: true })
  const target = findElement(document, selector)?.sourceCodeLocation?.startTag
  if (!target) return
  const tags = elements(document).flatMap(({ sourceCodeLocation: place }) => [place?.startTag, place?.endTag].filter((tag) => !!tag))
  const starts = tags.map((tag) => tag.startOffset).filter((offset) => offset <= target.startOffset)
  const ends = tags.map((tag) => tag.endOffset).filter((offset) => offset >= target.endOffset)
  // More of the page after the element than before it: captions and results usually follow.
  for (let size = maxProposalBytes; size > 64; size = Math.floor(size * 0.8)) {
    const start = Math.min(...starts.filter((offset) => offset >= target.startOffset - size / 3))
    const end = Math.max(...ends.filter((offset) => offset <= Math.max(target.endOffset, start + size)))
    const part = text.slice(start, end)
    if (bytes(part) <= maxProposalBytes) return part
  }
}
