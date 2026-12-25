import { parse } from 'parse5'
import type { DefaultTreeAdapterTypes as T } from 'parse5'
import { inputHtml, maxProposalBytes } from './contracts'
import type { editsSchema } from './contracts'
import type { z } from 'zod'
import { attr, everyElement, elements, findElement, nodeSelector, nodeText } from './page/html'
import type { ElementNode } from './page/html'
import { idSelector } from './selector'

const linking = ['href', 'src', 'srcset', 'imagesrcset', 'srcdoc', 'action', 'formaction', 'data', 'http-equiv', 'nonce', 'ping', 'background',
  'poster', 'manifest', 'codebase', 'archive', 'cite', 'longdesc', 'profile', 'usemap', 'attributionsrc', 'target', 'download', 'xlink:href', 'is']
// What visitors read or send stays the author's own. Repairs may add names for assistive technology.
const content = ['id', 'hidden', 'disabled', 'inert', 'type', 'name', 'value', 'placeholder', 'title', 'label', 'maxlength', 'min', 'max', 'pattern', 'contenteditable', 'open', 'checked', 'selected',
  // An element that is hidden or styled away passes a check without being repaired.
  'class', 'aria-hidden']
/** Styles that could load something or hide the author's words. CSS escapes and comments can disguise either. */
const riskyStyle = /url|image|src\s*\(|@import|\\|\/\*|content\s*:|display\s*:\s*none|visibility|opacity|clip|font-size\s*:\s*0/i

function protectedContent(html: string) {
  // Page scripts copy the content of a template into the page, so it is protected like everything else.
  const nodes = everyElement(parse(html))
  return [nodeText(parse(html)), ...nodes.map((node) => {
    const kept = node.attrs.filter(({ name, value }) => name.startsWith('on') || linking.includes(name) || content.includes(name)
      || (name === 'style' && riskyStyle.test(value)))
    const active = ['script', 'iframe', 'embed', 'object', 'base', 'style', 'link', 'meta'].includes(node.tagName)
    return JSON.stringify([node.tagName, active ? node.attrs : kept, active && nodeText(node), 'content' in node && nodeText((node as T.Template).content)])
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
const isPicture = (element: ElementNode) => ['img', 'area'].includes(element.tagName) || (element.tagName === 'input' && /^image$/i.test(attr(element, 'type') ?? ''))
const inTabOrder = (element: ElementNode) => /^\s*\+?\d+\s*$/.test(attr(element, 'tabindex') ?? '')

/** Edits keep every element, so the same position is the same element. */
function pairs(before: string, after: string): [ElementNode, ElementNode, ElementNode[]][] {
  const old = everyElement(parse(before))
  const now = everyElement(parse(after))
  return now.map((element, index) => [old[index], element, now])
}

/** Whether an edit removes a name, a role or a place in the Tab order that the author gave, or puts words where nobody hears them. */
function takesAway(before: string, after: string): boolean {
  return pairs(before, after).some(([old, now]) => {
    const changed = (name: string) => attr(now, name) !== attr(old, name)
    return [...spoken, ...borrowed].some((name) => attr(old, name)?.trim() && !attr(now, name)?.trim())
      || (changed('role') && (silent.test(attr(now, 'role')?.trim() ?? '') || !!attr(old, 'role')?.trim() && !silent.test(attr(old, 'role')!.trim()) && !attr(now, 'role')?.trim()))
      || (changed('tabindex') && !inTabOrder(now))
      || (changed('alt') && !isPicture(now))
  })
}

/** Roughly what a screen reader says for an element that another one points to. */
function nameOf(element: ElementNode): string {
  const own = attr(element, 'aria-label')?.trim() || attr(element, 'alt')?.trim()
  if (own) return own
  const inside = elements(element).map((node) => attr(node, 'aria-label')?.trim() || attr(node, 'alt')?.trim()).filter(Boolean)
  return [nodeText(element), ...inside].filter(Boolean).join(' ') || attr(element, 'title')?.trim() || attr(element, 'value')?.trim() || ''
}

export interface AddedWords { selector?: string; words: string }
/**
 * Words for assistive technology that a model added or changed, with the element that now carries them. Code cannot tell
 * whether they are true, so a person has to. Empty words mean that a picture was marked as decoration.
 */
export function wordsAdded(before: string, after: string): AddedWords[] {
  return pairs(before, after).flatMap(([old, now, all]) => {
    const id = attr(now, 'id')
    const place = nodeSelector(now)
    // Inside a template there is no place on the page to point to.
    const selector = id && all.filter((element) => attr(element, 'id') === id).length === 1 ? idSelector(id) : place.startsWith('html') ? place : undefined
    const changed = (name: string) => attr(now, name) !== undefined && attr(now, name) !== attr(old, name)
    const named = (target: string) => { const found = all.find((element) => attr(element, 'id') === target); return (found && nameOf(found)) || '#' + target }
    const texts = [
      ...spoken.filter(changed).map((name) => ({ name, text: attr(now, name)!.trim() })),
      ...borrowed.filter(changed).map((name) => ({ name, text: attr(now, name)!.trim().split(/\s+/).filter(Boolean).map(named).join(' ') })),
      ...(changed('for') ? [{ name: 'for', text: nameOf(now) || '#' + attr(now, 'for') }] : []),
    ]
    return texts.filter(({ name, text }) => text || name === 'alt').map(({ text }) => ({ ...(selector && { selector }), words: text }))
  })
}

const bytes = (text: string) => new TextEncoder().encode(text).length
const address = /(=\s*)(data:[\w.+-]*\/?[\w.+-]*[;,][^\s>"']*)|data:[\w.+-]*\/?[\w.+-]*[;,][^"'<>]*/gi
/** A drawing written as text is the only file a model can read. */
const isDrawing = (value: string) => /^\s*data:image\/svg\+xml/i.test(value) && !/base64/i.test(value) && value.toLowerCase().lastIndexOf('data:') === value.toLowerCase().indexOf('data:')
/** Browsers skip line breaks and tabs inside an address. */
const holdsFile = (value: string) => { const plain = value.replace(/[\t\n\r]/g, ''); return /data:/i.test(plain) && !isDrawing(plain) }

/**
 * What a model may see of the page. Scripts, style sheets, the code of event attributes and comments stay here: a model may
 * not change them anyway. Embedded files are encoded and may be private, so their whole address is left out.
 */
function forModel(html: string): string {
  // Without scripting the content of <noscript> is read as elements instead of plain words.
  const document = parse(html, { sourceCodeLocationInfo: true, scriptingEnabled: false })
  const cuts: { start: number; end: number; text: string }[] = []
  const comments = (parent: T.ParentNode) => {
    for (const node of parent.childNodes) {
      if (node.nodeName === '#comment' && node.sourceCodeLocation) cuts.push({ start: node.sourceCodeLocation.startOffset, end: node.sourceCodeLocation.endOffset, text: '' })
      if ('childNodes' in node) comments(node)
      if ('content' in node) comments(node.content)
    }
  }
  comments(document)
  for (const element of everyElement(document)) {
    const place = element.sourceCodeLocation
    if (!place) continue
    if (['script', 'style'].includes(element.tagName) && place.startTag) cuts.push({ start: place.startTag.endOffset, end: place.endTag?.startOffset ?? place.endOffset, text: '' })
    for (const { name, prefix, value } of element.attrs) {
      const full = prefix ? prefix + ':' + name : name
      const range = place.attrs?.[full] ?? place.attrs?.[full.toLowerCase()]
      if (range && (name.startsWith('on') || holdsFile(value))) cuts.push({ start: range.startOffset, end: range.endOffset, text: full + (name.startsWith('on') ? '="..."' : '="data:..."') })
    }
  }
  let text = ''
  let from = 0
  // The parser can list a part twice, or inside another part.
  for (const { start, end, text: put } of cuts.sort((left, right) => left.start - right.start || right.end - left.end)) {
    if (start < from) continue
    text += html.slice(from, start) + put
    from = end
  }
  text += html.slice(from)
  // Whatever the parser dropped or read as plain words.
  return text.replace(/<!--[^]*?(?:-->|$)/g, '').replace(address, (match, equals?: string, bare?: string) => isDrawing(bare ?? match) ? match : (equals ?? '') + 'data:...')
    .replace(/[\w+/=-]{160,}/g, '...')
}

/**
 * The part of the page a model gets to see: all of a short page, otherwise the whole tags around the element.
 * Edits are matched against the full page, so an excerpt never limits or loosens that check.
 */
export function excerpt(html: string, selector: string): string | undefined {
  const text = forModel(html)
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
