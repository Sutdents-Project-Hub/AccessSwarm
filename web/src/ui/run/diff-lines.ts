import { diffArrays } from 'diff'

const long = 400
/** A picture written into a page is one attribute of many thousand letters. */
const short = (text: string) => text.replace(/(data:[\w.+/-]*)[^"'\s)<>]{60,}/g, '$1…')
const clipped = (line: string) => line.length > long ? line.slice(0, long - 120) + ' … ' + line.slice(-120) : line
const tags = (lines: string[]) => lines.flatMap((line) => line.split(/(?=<)/))

/** The changed tags of lines too long to read, each with the tag before it. Many saved pages are one single line. */
function byTag(removed: string[], added: string[]): string[] {
  let skipped = false
  return diffArrays(tags(removed), tags(added)).flatMap((part, index, parts) => {
    if (part.added || part.removed) { skipped = false; return part.value.map((tag) => (part.added ? '+' : '-') + tag) }
    const near = index < parts.length - 1 ? part.value.slice(-1) : []
    const gap = part.value.length > near.length && !skipped ? [' …'] : []
    skipped = !near.length
    return [...gap, ...near.map((tag) => ' ' + tag)]
  })
}

/** The lines of a patch as a person reads them. Only the view is shortened, never the file. */
export function readableDiff(diff: string): string[] {
  const lines = diff.split('\n').filter((line) => line && !/^(={3,}|--- |\+\+\+ |\\ No newline)/.test(line)).map(short)
  const result: string[] = []
  for (let at = 0; at < lines.length;) {
    let middle = at
    while (lines[middle]?.startsWith('-')) middle++
    let end = middle
    while (lines[end]?.startsWith('+')) end++
    if (end === at) { result.push(lines[at++]); continue }
    const block = lines.slice(at, end)
    result.push(...block.some((line) => line.length > long)
      ? byTag(lines.slice(at, middle).map((line) => line.slice(1)), lines.slice(middle, end).map((line) => line.slice(1))) : block)
    at = end
  }
  return result.map(clipped)
}
