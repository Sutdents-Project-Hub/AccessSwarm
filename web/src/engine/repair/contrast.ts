import { attr, attributeEdit, elements, nodeText } from '../page/html'
import { splitTopLevel } from '../hover'
import type { Context } from './source'
import { insertAt, insertStyle } from './source'

type Colour = [number, number, number]

function parseHex(value: string): Colour | undefined {
  const digits = /^#([0-9a-f]{6})/i.exec(value)?.[1]
  return digits ? [0, 2, 4].map((at) => Number.parseInt(digits.slice(at, at + 2), 16)) as Colour : undefined
}
const hex = (colour: Colour) => '#' + colour.map((part) => part.toString(16).padStart(2, '0')).join('')

function luminance(colour: Colour): number {
  const [red, green, blue] = colour.map((part) => {
    const value = part / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

export function contrastRatio(first: string, second: string): number {
  const [left, right] = [parseHex(first), parseHex(second)].map((colour) => colour ? luminance(colour) : 0)
  return (Math.max(left, right) + 0.05) / (Math.min(left, right) + 0.05)
}

/** Mixes in just enough black or white to reach the ratio, so the hue stays recognisable. */
export function readableColour(foreground: string, background: string, required: number): string | undefined {
  const [from, against] = [parseHex(foreground), parseHex(background)]
  if (!from || !against) return
  const darker = luminance(from) <= luminance(against)
  for (const end of darker ? [0, 255] : [255, 0]) {
    for (let step = 1; step <= 100; step++) {
      const mixed = from.map((part) => Math.round(part + (end - part) * step / 100)) as Colour
      if (contrastRatio(hex(mixed), background) >= required + 0.02) return hex(mixed)
    }
  }
}

interface RuleBlock { prelude: string; preludeStart: number; bodyStart: number; end: number }

/** Finds rule blocks in source order, including those inside media queries. Comments keep their length. */
function ruleBlocks(css: string): RuleBlock[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (comment) => ' '.repeat(comment.length))
  const blocks: RuleBlock[] = []
  const open: { prelude: string; preludeStart: number; bodyStart: number }[] = []
  let start = 0
  let quote = ''
  for (let index = 0; index < text.length; index++) {
    const character = text[index]
    if (character === '\\') { index++; continue }
    if (quote) { if (character === quote) quote = ''; continue }
    if (character === '"' || character === "'") quote = character
    else if (character === '{') { open.push({ prelude: text.slice(start, index).trim(), preludeStart: start, bodyStart: index + 1 }); start = index + 1 }
    else if (character === ';') start = index + 1
    else if (character === '}') {
      const block = open.pop()
      if (block && !block.prelude.startsWith('@')) blocks.push({ ...block, end: index })
      start = index + 1
    }
  }
  return blocks.sort((left, right) => left.bodyStart - right.bodyStart)
}

/** Has to match the form that page/evidence.ts reports. */
const normalise = (selector: string) => selector.replace(/["']/g, '').replace(/\s*([>+~,])\s*/g, '$1').replace(/\s+/g, ' ').trim()
const colourDeclaration = /(^|[;{]|\*\/)(\s*color\s*:\s*)([^;}]+?)(\s*(?:!important\s*)?)(?=;|$)/gi

/** `scoped` leaves the shared rule alone and corrects only this element, right behind that rule. */
export function correctTextColour(context: Context, scoped = false): string {
  const { contrast } = context.barrier
  const { html } = context.source
  const colour = contrast && readableColour(contrast.foreground, contrast.background, contrast.required)
  if (!colour) return html
  const style = attr(context.element, 'style')
  if (style && /(?:^|;)\s*color\s*:/i.test(style)) {
    return scoped ? html : attributeEdit(context.element, {
      style: style.replace(/((?:^|;)\s*color\s*:\s*)[^;!]+/i, (_, name: string) => name + colour) }, html)
  }
  const rule = contrast.rule
  const sheet = rule && context.related.filter((node) => node.tagName === 'style')[rule.sheet]
  const offset = sheet?.sourceCodeLocation?.startTag?.endOffset
  if (!rule || !sheet || offset === undefined) {
    // An inherited colour gives way to any rule, so this one needs no weight and never hides a selected state.
    return scoped ? html : insertStyle(html, ':where(' + context.selector + ') { color: ' + colour + '; }') ?? html
  }
  const css = html.slice(offset, sheet.sourceCodeLocation!.endTag?.startOffset ?? html.length)
  const block = ruleBlocks(css).filter((entry) => normalise(entry.prelude) === rule.selector
    && css.slice(entry.bodyStart, entry.end).match(colourDeclaration))[rule.index]
  if (!block) return html
  if (scoped) {
    const selector = splitTopLevel(block.prelude, /,/).map(({ text }) =>
      text.trim().replace(/(::[\w-]+)?$/, (pseudo) => ':where(' + context.selector + ')' + pseudo)).join(', ')
    return insertAt(html, offset + block.end + 1, '\n' + selector + ' { color: ' + colour + '; }')
  }
  const body = css.slice(block.bodyStart, block.end)
  const last = [...body.matchAll(colourDeclaration)].at(-1)!
  const at = offset + block.bodyStart + last.index + last[1].length + last[2].length
  return html.slice(0, at) + colour + html.slice(at + last[3].length)
}

export const resetsOutline = (html: string, nodes: ReturnType<typeof elements>) => /outline\s*:\s*(?:none|0)\b/i.test(
  nodes.filter((node) => node.tagName === 'style').map(nodeText).join('\n')) || /style="[^"]*outline\s*:\s*(?:none|0)\b/i.test(html)
