import { parse, serialize, defaultTreeAdapter } from 'parse5'
import type { DefaultTreeAdapterTypes as T } from 'parse5'
import { sourceSchema } from '../contracts'
import type { Source } from '../contracts'
import { instrumentPreview } from './loop-budget'

export type ElementNode = T.Element
type Parent = T.ParentNode
const adapter = defaultTreeAdapter

export function attr(element: ElementNode, name: string): string | undefined {
  return element.attrs.find((attribute) => attribute.name === name)?.value
}

export function setAttr(element: ElementNode, name: string, value: string): void {
  const existing = element.attrs.find((attribute) => attribute.name === name)
  if (existing) existing.value = value
  else element.attrs.push({ name, value })
}

export function elements(parent: Parent): ElementNode[] {
  return parent.childNodes.flatMap((node) => adapter.isElementNode(node) ? [node, ...elements(node)] : [])
}

export function nodeSelector(element: ElementNode): string {
  if (!element.parentNode || !adapter.isElementNode(element.parentNode)) return element.tagName
  const parent = element.parentNode
  const siblings = parent.childNodes.filter(
    (child) => adapter.isElementNode(child) && child.tagName === element.tagName,
  )
  return nodeSelector(parent) + ' > ' + element.tagName + ':nth-of-type(' + (siblings.indexOf(element) + 1) + ')'
}

export function findElement(document: Parent, selector: string): ElementNode | undefined {
  return elements(document).find((element) =>
    ('#' + attr(element, 'id') === selector && attr(element, 'id') !== undefined) || nodeSelector(element) === selector)
}

export function nodeText(parent: Parent): string {
  return parent.childNodes.map((node) => {
    if (adapter.isTextNode(node)) return node.value
    if (adapter.isElementNode(node)) return nodeText(node)
    return ''
  }).join('').trim()
}

export function attributeEdit(element: ElementNode, attributes: Record<string, string>, html: string): string {
  const opening = element.sourceCodeLocation?.startTag
  if (!opening) return html
  let tag = html.slice(opening.startOffset, opening.endOffset)
  const insertions: string[] = []
  const replacements = []
  for (const [name, value] of Object.entries(attributes)) {
    const escaped = value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
    const attribute = element.sourceCodeLocation?.attrs?.[name]
    if (!attribute) insertions.push(' ' + name + '="' + escaped + '"')
    else if (attr(element, name) !== value) replacements.push({
      start: attribute.startOffset - opening.startOffset, end: attribute.endOffset - opening.startOffset, value: name + '="' + escaped + '"',
    })
  }
  for (const { start, end, value } of replacements.sort((left, right) => right.start - left.start)) {
    tag = tag.slice(0, start) + value + tag.slice(end)
  }
  if (insertions.length) tag = tag.replace(/(\s*\/?>)$/, (end) => insertions.join('') + end)
  return html.slice(0, opening.startOffset) + tag + html.slice(opening.endOffset)
}

const blockedElements = new Set([
  'base', 'link', 'iframe', 'frame', 'frameset', 'object', 'embed', 'portal', 'fencedframe',
  'noscript', 'template', 'animate', 'animatetransform', 'animatemotion', 'set', 'foreignobject',
])
const outbound = new Set([
  'src', 'srcset', 'href', 'ping', 'action', 'formaction', 'background', 'poster', 'srcdoc',
  'data', 'codebase', 'archive', 'manifest', 'imagesrcset', 'attributionsrc', 'profile', 'longdesc',
])
const fragment = /^#[\p{L}\p{N}_.:%-]*$/u
const imageData = /^data:image\/(?:png|gif|jpeg|webp|avif|svg\+xml)[;,]/i

export function preparePage(source: Source, options?: { nonce: string; parentOrigin: string; agent: string }): {
  html: string; exclusions: string[];
} {
  sourceSchema.parse(source)
  const document = parse(source.html)
  const excluded = new Set<string>()
  for (const element of elements(document)) {
    const tag = element.tagName.toLowerCase()
    if (blockedElements.has(tag) || (tag === 'meta' && attr(element, 'http-equiv') !== undefined)) {
      excluded.add(tag === 'meta' && attr(element, 'http-equiv')?.trim().toLowerCase() === 'refresh'
        ? 'Suppressed meta refresh navigation.' : 'Excluded <' + tag + '> element.')
      adapter.detachNode(element)
      continue
    }
    if (tag === 'script') {
      if (attr(element, 'src') !== undefined) {
        excluded.add('Excluded page scripts.')
        adapter.detachNode(element)
        continue
      }
    }
    if (options && source.mode === 'user') {
      if (tag === 'script') {
        const type = attr(element, 'type')?.trim().toLowerCase()
        if (!type || /^(?:text|application)\/(?:java|ecma)script$/.test(type) || type === 'module') {
          for (const child of element.childNodes) {
            if (adapter.isTextNode(child)) child.value = instrumentPreview(child.value, type === 'module' ? 'module' : 'script')
          }
        }
      }
      for (const attribute of element.attrs) {
        if (attribute.name.startsWith('on')) attribute.value = instrumentPreview(attribute.value, 'handler')
      }
    }
    const originalHref = attr(element, 'href')
    element.attrs = element.attrs.filter((attribute) => {
      const { name, value } = attribute
      if (name.startsWith('data-accessswarm-')) return false
      if (['nonce', 'target', 'formtarget', 'download', 'autofocus', 'autoplay'].includes(name)) return false
      if (!outbound.has(name)) return true
      if (name === 'href' && fragment.test(value)) return true
      if (tag === 'img' && name === 'src' && (imageData.test(value) || value.startsWith('blob:'))) return true
      if (value) excluded.add('Excluded URL on <' + tag + '> ' + name + '.')
      if (name === 'href' && ['a', 'area'].includes(tag)) attribute.value = '#'
      else return false
      return true
    })
    if (['a', 'area'].includes(tag) && originalHref !== undefined && !fragment.test(originalHref)) {
      setAttr(element, 'data-accessswarm-navigation', originalHref.startsWith('javascript:') ? '' : originalHref)
    }
    if (attr(element, 'style')?.match(/url\s*\(/i) || (tag === 'style' && /(?:url\s*\(|@import\b)/i.test(nodeText(element)))) {
      excluded.add('External CSS URLs and imports are blocked by the sandbox.')
    }
  }
  if (options) {
    const head = elements(document).find((element) => element.tagName === 'head')
    if (!head) throw new Error('Cannot mount document without a head and body.')
    const csp = adapter.createElement('meta', 'http://www.w3.org/1999/xhtml' as ElementNode['namespaceURI'], [
      { name: 'http-equiv', value: 'Content-Security-Policy' },
      { name: 'content', value: [
        "default-src 'none'", "base-uri 'none'", "form-action 'none'",
        "script-src 'unsafe-inline'", "style-src 'unsafe-inline'", 'img-src data: blob:', 'font-src data: blob:',
        "connect-src 'none'", "frame-src 'none'", "object-src 'none'", "media-src 'none'",
      ].join('; ') },
    ])
    if (head.childNodes[0]) adapter.insertBefore(head, csp, head.childNodes[0])
    else adapter.appendChild(head, csp)
    const script = adapter.createElement('script', csp.namespaceURI, [
      { name: 'nonce', value: options.nonce },
      { name: 'data-accessswarm-parent', value: options.parentOrigin },
      { name: 'data-accessswarm-agent', value: source.mode },
    ])
    adapter.insertText(script, options.agent.replace(/<\/script/gi, '<\\/script'))
    const first = head.childNodes[1]
    if (first) adapter.insertBefore(head, script, first)
    else adapter.appendChild(head, script)
  }
  return { html: serialize(document), exclusions: [...excluded].sort() }
}
