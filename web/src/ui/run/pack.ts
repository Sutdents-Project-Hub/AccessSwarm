/*
 * A run keeps the whole page once per attempt. Storing each copy as a difference from an
 * earlier one keeps a long run on a large page inside the browser's session storage.
 * Lines of a thousand letters are common in saved pages, and a code change repeats them as
 * context. Such a line is stored on its own, so every text that contains it can share it.
 */
type Entry = string | [base: number, prefix: number, suffix: number, middle: string] | { parts: (string | number)[] }
const marker = '\u0000page:'
const threshold = 400
const longLine = 1000
/** How many earlier texts are compared. The closest one is nearly always among the last few. */
const nearby = 6

export function pack(value: unknown): string {
  const table: Entry[] = []
  const originals: (string | undefined)[] = []
  const seen = new Map<string, number>()

  function closest(item: string): Entry {
    let best: Entry = item
    let shared = 0
    for (let index = originals.length - 1, tries = 0; index >= 0 && tries < nearby; index--) {
      const base = originals[index]
      if (base === undefined) continue
      tries++
      const limit = Math.min(base.length, item.length)
      let prefix = 0
      while (prefix < limit && base[prefix] === item[prefix]) prefix++
      let suffix = 0
      while (suffix < limit - prefix && base[base.length - 1 - suffix] === item[item.length - 1 - suffix]) suffix++
      if (prefix + suffix <= shared) continue
      shared = prefix + suffix
      best = [index, prefix, suffix, item.slice(prefix, item.length - suffix)]
    }
    return best
  }

  function keep(item: string): number {
    const known = seen.get(item)
    if (known !== undefined) return known
    const parts = split(item)
    const entry = parts.length > 1 ? { parts: parts.map((part) => part.length < threshold ? part : keep(part)) } : closest(item)
    const index = table.push(entry) - 1
    originals.push(parts.length > 1 ? undefined : item)
    seen.set(item, index)
    return index
  }

  const body = JSON.stringify(value, (_, item: unknown) => typeof item === 'string' && item.length >= threshold ? marker + keep(item) : item)
  return JSON.stringify([table, body])
}

/** Long lines on their own, without the mark that a code change puts in front, and everything between them together. */
function split(text: string): string[] {
  const parts: string[] = []
  let from = 0
  for (let start = 0; start < text.length;) {
    const next = text.indexOf('\n', start)
    const end = next < 0 ? text.length : next
    if (end - start >= longLine) {
      const line = /[ +-]/.test(text[start]) ? start + 1 : start
      if (line > from) parts.push(text.slice(from, line))
      parts.push(text.slice(line, end))
      from = end
    }
    start = end + 1
  }
  if (from < text.length) parts.push(text.slice(from))
  return parts
}

export function unpack(text: string): unknown {
  const [table, body] = JSON.parse(text) as [Entry[], string]
  const pages: string[] = []
  for (const entry of table) {
    if (typeof entry === 'string') pages.push(entry)
    else if ('parts' in entry) pages.push(entry.parts.map((part) => typeof part === 'number' ? pages[part] : part).join(''))
    else {
      const [base, prefix, suffix, middle] = entry
      const source = pages[base]
      pages.push(source.slice(0, prefix) + middle + source.slice(source.length - suffix))
    }
  }
  return JSON.parse(body, (_, item: unknown) =>
    typeof item === 'string' && item.startsWith(marker) ? pages[Number(item.slice(marker.length))] : item)
}
