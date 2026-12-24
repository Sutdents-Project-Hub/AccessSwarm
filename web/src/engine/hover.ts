/** Splits on a character at the top level, outside brackets, parentheses and strings. */
export function splitTopLevel(text: string, stops: RegExp): { text: string; index: number }[] {
  const parts: { text: string; index: number }[] = []
  let depth = 0
  let quote = ''
  let start = 0
  for (let index = 0; index < text.length; index++) {
    const character = text[index]
    if (character === '\\') { index++; continue }
    if (quote) { if (character === quote) quote = ''; continue }
    if (character === '"' || character === "'") quote = character
    else if ('([{'.includes(character)) depth++
    else if (')]}'.includes(character)) depth--
    else if (!depth && stops.test(character)) {
      parts.push({ text: text.slice(start, index), index: start })
      start = index + 1
    }
  }
  parts.push({ text: text.slice(start), index: start })
  return parts
}

export interface HoverParts {
  /** Matches the hovered element, without the pseudo-class. */
  trigger: string
  combinator: '' | ' ' | '>' | '+' | '~'
  /** The compound right after the hovered one, and whatever follows it. */
  next: string
  rest: string
}

/** Understands one `:hover` in a plain compound, such as `.menu > li:hover > ul a`. */
export function hoverParts(selector: string): HoverParts | undefined {
  const text = selector.trim().replace(/\s+/g, ' ').replace(/ ?([>+~]) ?/g, '$1')
  const at = text.indexOf(':hover')
  if (at < 0 || text.indexOf(':hover', at + 1) >= 0 || /[([]/.test(text.slice(at + 6, at + 7))) return
  const compounds = splitTopLevel(text, /[ >+~]/)
  const position = compounds.findIndex((part) => part.index <= at && at < part.index + part.text.length)
  const hovered = compounds[position]
  // `:not(:hover)` and `:is(a:hover)` keep their depth, so the pseudo-class must sit at the top level.
  if (!hovered || splitTopLevel(hovered.text, /:/).every((part) => !/^hover\b/.test(part.text))) return
  const own = hovered.text.replace(':hover', '')
  const end = hovered.index + hovered.text.length
  const following = compounds[position + 1]
  return {
    trigger: text.slice(0, hovered.index) + (own || '*'),
    combinator: (following ? text[end] : '') as HoverParts['combinator'],
    next: following?.text ?? '', rest: following ? text.slice(following.index + following.text.length) : '',
  }
}

/** The same rule for keyboard focus. A revealed sibling has to stay open while focus is inside it. */
export function focusSelector(selector: string): string {
  return splitTopLevel(selector, /,/).flatMap(({ text }) => {
    const parts = hoverParts(text)
    if (!parts) return []
    const { trigger, combinator, next, rest } = parts
    const open = trigger + ':focus-within' + combinator + next + rest
    return combinator === '+' || combinator === '~' ? [open, trigger + combinator + next + ':focus-within' + rest] : [open]
  }).map((text) => text.includes('[') ? text : text.replace(/([>+~])/g, ' $1 ')).join(', ')
}
