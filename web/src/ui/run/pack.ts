/*
 * A run keeps the whole page once per attempt. Storing each copy as a difference from the
 * previous one keeps a long run on a large page inside the browser's session storage.
 */
type Entry = string | [base: number, prefix: number, suffix: number, middle: string]
const marker = '\u0000page:'
const threshold = 400

export function pack(value: unknown): string {
  const table: Entry[] = []
  const originals: string[] = []
  const seen = new Map<string, number>()
  const body = JSON.stringify(value, (_, item: unknown) => {
    if (typeof item !== 'string' || item.length < threshold) return item
    let index = seen.get(item)
    if (index === undefined) {
      index = originals.length
      const base = originals.at(-1)
      if (base === undefined) table.push(item)
      else {
        const limit = Math.min(base.length, item.length)
        let prefix = 0
        while (prefix < limit && base[prefix] === item[prefix]) prefix++
        let suffix = 0
        while (suffix < limit - prefix && base[base.length - 1 - suffix] === item[item.length - 1 - suffix]) suffix++
        table.push([index - 1, prefix, suffix, item.slice(prefix, item.length - suffix)])
      }
      originals.push(item)
      seen.set(item, index)
    }
    return marker + index
  })
  return JSON.stringify([table, body])
}

export function unpack(text: string): unknown {
  const [table, body] = JSON.parse(text) as [Entry[], string]
  const pages: string[] = []
  for (const entry of table) {
    if (typeof entry === 'string') pages.push(entry)
    else {
      const [base, prefix, suffix, middle] = entry
      const source = pages[base]
      pages.push(source.slice(0, prefix) + middle + source.slice(source.length - suffix))
    }
  }
  return JSON.parse(body, (_, item: unknown) =>
    typeof item === 'string' && item.startsWith(marker) ? pages[Number(item.slice(marker.length))] : item)
}
