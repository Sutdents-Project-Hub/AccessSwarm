import { parse } from 'parse5'
import type { Barrier, Source } from '../contracts'
import { attr, attributeEdit, elements, nodeText } from '../page/html'
import type { ElementNode } from '../page/html'

export interface Context {
  source: Source
  element: ElementNode
  selector: string
  related: ElementNode[]
  barrier: Barrier
}

export const parsed = (html: string) => elements(parse(html, { sourceCodeLocationInfo: true }))
export const insertAt = (html: string, offset: number, text: string) => html.slice(0, offset) + text + html.slice(offset)

/** A role that an earlier repair added. */
const ownRole = /( tabindex="0") role="button"/

export function attributes({ source, element }: Context, values: Record<string, string>): string {
  let html = attributeEdit(element, values, source.html)
  if (values.tabindex !== '0') return html
  // Screen readers skip what is inside a button. A card stops being one as soon as something in it is a control.
  for (let node = element.parentNode; node && 'tagName' in node; node = node.parentNode) {
    const tag = node.sourceCodeLocation?.startTag
    if (tag) html = html.slice(0, tag.startOffset) + html.slice(tag.startOffset, tag.endOffset).replace(ownRole, '$1') + html.slice(tag.endOffset)
  }
  return html
}

export function withStyle(context: Context, rules: string): string {
  const before = attr(context.element, 'style') ?? ''
  return attributes(context, { style: before + (before.trimEnd().endsWith(';') || !before ? ' ' : '; ') + rules })
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** A page with its own policy usually signs its inline code. Use the same value so that ours is allowed too. */
function nonceFor(nodes: ElementNode[], tag: 'script' | 'style'): string {
  const values = new Set(nodes.filter((node) => node.tagName === tag && attr(node, 'src') === undefined).map((node) => attr(node, 'nonce')))
  const [value] = values
  return values.size === 1 && value ? ' nonce="' + escapeHtml(value) + '"' : ''
}

/** Script text sits in HTML, so a closing tag inside a string has to be broken up. */
export const literal = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')

export function insertScript(html: string, code: string): string {
  const nodes = parsed(html)
  const body = nodes.find((node) => node.tagName === 'body')
  return insertAt(html, body?.sourceCodeLocation?.endTag?.startOffset ?? html.length,
    '\n<script' + nonceFor(nodes, 'script') + '>\n' + code + '\n</script>\n')
}

const styleNote = '/* Keyboard access */'
export function insertStyle(html: string, css: string): string | undefined {
  const nodes = parsed(html)
  const own = nodes.find((node) => node.tagName === 'style' && nodeText(node).startsWith(styleNote))
  const end = own?.sourceCodeLocation?.endTag?.startOffset
  if (own && end !== undefined) return nodeText(own).includes(css) ? html : insertAt(html, end, css + '\n')
  const head = nodes.find((node) => node.tagName === 'head')
  const body = nodes.find((node) => node.tagName === 'body')
  const offset = head?.sourceCodeLocation?.endTag?.startOffset ?? body?.sourceCodeLocation?.startTag?.endOffset
    ?? nodes.filter((node) => node.tagName === 'style').at(-1)?.sourceCodeLocation?.endOffset
  if (offset === undefined) return
  return insertAt(html, offset, '\n<style' + nonceFor(nodes, 'style') + '>' + styleNote + '\n' + css + '\n</style>\n')
}

export const visibleFocus = 'outline: revert !important; outline-offset: 3px;'

function language({ element, related }: Context): string {
  for (let node: ElementNode | undefined = element; node; ) {
    const value = attr(node, 'lang')
    if (value) return value.toLowerCase()
    const parent: unknown = node.parentNode
    node = related.find((entry) => entry === parent)
  }
  return 'en'
}

type Texts = { en: string; hant: string; hans: string }
export function localized(context: Context, texts: Texts): string {
  const value = language(context)
  return !value.startsWith('zh') ? texts.en : /hans|cn|sg/.test(value) ? texts.hans : texts.hant
}

export function freeId(nodes: ElementNode[], base: string): string {
  const used = new Set(nodes.map((node) => attr(node, 'id')))
  for (let number = 1; ; number++) if (!used.has(base + '-' + number)) return base + '-' + number
}

/** Tasks may count elements of one tag, so an inserted one must not move the others. */
export function unusedTag(tags: readonly [string, ...string[]], beside: ElementNode): string {
  const siblings = beside.parentNode?.childNodes ?? []
  return tags.find((tag) => !siblings.some((node) => 'tagName' in node && node.tagName === tag)) ?? tags[0]
}

/** A visible sentence after the control, connected to it for screen readers as well. */
export function withHint(context: Context, texts: Texts): string {
  const id = freeId(context.related, 'key-hint')
  // Inside a label the sentence would become part of the field's name.
  let anchor = context.element
  for (let node: ElementNode | undefined = anchor; node; ) {
    if (node.tagName === 'label') anchor = node
    const parent: unknown = node.parentNode
    node = context.related.find((entry) => entry === parent)
  }
  const offset = anchor.sourceCodeLocation?.endOffset
  if (offset === undefined) return context.source.html
  const tag = unusedTag(['small', 'span', 'em', 'i'], anchor)
  const html = insertAt(context.source.html, offset, '<' + tag + ' id="' + id + '" style="display: block; font-size: 14px; font-style: normal;">'
    + localized(context, texts) + '</' + tag + '>')
  // The hint is behind the control, so the offsets of its start tag still hold.
  return attributeEdit(context.element, {
    'aria-describedby': [attr(context.element, 'aria-describedby'), id].filter(Boolean).join(' ') }, html)
}
