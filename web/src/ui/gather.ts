import { parse } from 'parse5'
import { attr, elements } from '../engine/page/html'

/*
 * Most small sites keep their styles and scripts in separate files, and a checked page may not load any.
 * This writes the files a page asks for into one copy of it, and takes them out again before anything is downloaded.
 */

export interface SiteFile { path: string; file: Blob }

/** What stood in the page before a file took its place. */
export interface Piece { id: number; kind: 'block' | 'late' | 'image'; original: string; sum: number }

export interface Gathered {
  html: string
  pieces: Piece[]
  /** Names of the files now inside the page. */
  joined: string[]
  /** Files the page asks for that nobody handed over. */
  missing: string[]
  /** Files that would make the page too large, or scripts that load further scripts. */
  left: string[]
}

/** Below the limit of one megabyte, so that repairs still fit. */
const room = 900 * 1024
const mimes: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml',
  woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf',
}
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
const typeOf = (path: string) => mimes[nameOf(path).split('.').at(-1)!.toLowerCase()]
const isPage = (path: string) => /\.html?$/i.test(path)

/** Every page in the pile. The one a visitor most likely means comes first. */
export function pagesIn(files: readonly SiteFile[]): string[] {
  const rank = (path: string) => path.split('/').length * 2 - (/^index\.html?$/i.test(nameOf(path)) ? 1 : 0)
  return files.map((entry) => entry.path).filter(isPage).sort((left, right) => rank(left) - rank(right) || left.localeCompare(right))
}

function find(files: readonly SiteFile[], reference: string, from: string): SiteFile | string | undefined {
  // Other sites, data and links inside the page are not files of this one.
  if (!reference.trim() || /^\s*(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(reference)) return
  let path: string
  try { path = decodeURIComponent(new URL(reference, 'https://page.invalid/' + from.split('/').map(encodeURIComponent).join('/')).pathname.slice(1)) } catch { return }
  const only = (found: SiteFile[]) => found.length === 1 ? found[0] : undefined
  return files.find((entry) => entry.path === path)
    // A path from the root of the site, or files picked one by one without their folders.
    ?? only(files.filter((entry) => entry.path.endsWith('/' + path))) ?? only(files.filter((entry) => nameOf(entry.path) === nameOf(path))) ?? (path || undefined)
}

/** Old pages may use another encoding than the one browsers assume today. */
async function read(file: Blob, fallback?: string): Promise<{ text: string; charset?: string }> {
  const bytes = await file.arrayBuffer()
  const named = fallback ?? /charset\s*=\s*["']?\s*([\w-]+)/i.exec(new TextDecoder('latin1').decode(bytes.slice(0, 1024)))?.[1]
  try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) } } catch { /* Not UTF-8. */ }
  try { return { text: new TextDecoder(named).decode(bytes), charset: named } } catch { return { text: new TextDecoder().decode(bytes) } }
}

async function dataUrl(file: Blob, type: string, mark = ''): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let text = ''
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return 'data:' + type + mark + ';base64,' + btoa(text)
}

function checksum(text: string): number {
  let sum = 0x811c9dc5
  for (let at = 0; at < text.length; at++) sum = Math.imul(sum ^ text.charCodeAt(at), 0x01000193)
  return sum >>> 0
}

const escaped = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
const opening = (kind: 'script' | 'style', id: number) => '<' + kind + ' data-accessswarm-file="' + id + '"'
const place = (id: number) => '<script data-accessswarm-place="' + id + '"></script>'
const imageStart = (type: string, id: number) => 'src="data:' + type + ';file=' + id + ';base64,'

export async function gather(files: readonly SiteFile[], page: string): Promise<Gathered> {
  const source = files.find((entry) => entry.path === page)
  if (!source) throw new Error('The page is not among the files.')
  const { text, charset } = await read(source.file)
  // The copy is written as UTF-8, so the page has to say so.
  const html = charset ? text.replace(/(<meta[^>]*charset\s*=\s*["']?\s*)[\w-]+/i, '$1utf-8') : text
  const joined = new Set<string>()
  const missing = new Set<string>()
  const left = new Set<string>()
  const pieces: Piece[] = []
  const edits: { start: number; end: number; text: string }[] = []
  let size = new Blob([html]).size

  const lookup = (reference: string, from: string): SiteFile | undefined => {
    const found = find(files, reference, from)
    if (typeof found === 'string') missing.add(found)
    else return found
  }
  /** Counts a file against the limit. */
  const fits = (entry: SiteFile, bytes: number) => {
    if (size + bytes > room) { left.add(entry.path); return false }
    size += bytes
    joined.add(entry.path)
    return true
  }

  async function sheet(entry: SiteFile, seen: string[]): Promise<string> {
    let css = (await read(entry.file, charset)).text
    const swap = async (pattern: RegExp, change: (match: RegExpExecArray) => Promise<string>) => {
      let next = ''
      let last = 0
      for (const match of css.matchAll(pattern)) {
        next += css.slice(last, match.index) + await change(match)
        last = match.index + match[0].length
      }
      css = next + css.slice(last)
    }
    await swap(/@import\s+(?:url\(\s*)?(["']?)([^"')\s;]+)\1\s*\)?\s*([^;]*);/gi, async (match) => {
      const [whole, , reference, condition] = match
      const inner = /\b(?:layer|supports)\b/i.test(condition) ? undefined : lookup(reference, entry.path)
      if (!inner || seen.includes(inner.path) || !fits(inner, inner.file.size)) return whole
      const body = await sheet(inner, [...seen, inner.path])
      return condition.trim() ? '@media ' + condition.trim() + ' {\n' + body + '\n}' : body
    })
    await swap(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, async (match) => {
      const [whole, , reference] = match
      const asset = typeOf(reference.replace(/[?#].*$/, '')) && !/^\s*(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(reference) ? lookup(reference, entry.path) : undefined
      const type = asset && typeOf(asset.path)
      return asset && type && fits(asset, asset.file.size * 4 / 3) ? 'url("' + await dataUrl(asset.file, type) + '")' : whole
    })
    return css
  }

  const document = parse(html, { sourceCodeLocationInfo: true })
  const all = elements(document)
  const add = (kind: Piece['kind'], start: number, end: number, write: (id: number) => string) => {
    const id = pieces.length + 1
    const text = write(id)
    pieces.push({ id, kind, original: html.slice(start, end), sum: checksum(text) })
    return { start, end, text, id }
  }
  const attributes = (element: (typeof all)[number], without: string[]) => element.attrs
    .filter(({ name }) => !without.includes(name)).map(({ name, value }) => ' ' + name + '="' + escaped(value) + '"').join('')
  let late = ''

  for (const element of all) {
    const at = element.sourceCodeLocation
    if (!at) continue
    if (element.tagName === 'link' && /(?:^|\s)stylesheet(?:\s|$)/i.test(attr(element, 'rel') ?? '') && !/alternate/i.test(attr(element, 'rel') ?? '')) {
      const entry = lookup(attr(element, 'href') ?? '', page)
      if (!entry || !fits(entry, entry.file.size)) continue
      const css = (await sheet(entry, [entry.path])).replace(/<\/style/gi, '<\\/style')
      edits.push(add('block', at.startOffset, at.endOffset, (id) => opening('style', id) + attributes(element, ['rel', 'href', 'type', 'integrity', 'crossorigin']) + '>\n' + css + '\n</style>'))
    } else if (element.tagName === 'script' && attr(element, 'src') !== undefined) {
      const entry = lookup(attr(element, 'src')!, page)
      if (!entry) continue
      const { text } = await read(entry.file, charset)
      const module = attr(element, 'type')?.trim().toLowerCase() === 'module'
      // A module that loads others needs them from a server.
      if (module && /(?:^|[;\n])\s*(?:import\b|export\b[^;\n]*\bfrom\b)|\bimport\s*\(/.test(text)) { left.add(entry.path); continue }
      if (!fits(entry, entry.file.size)) continue
      const code = text.replace(/<\/script/gi, '<\\/script')
      const write = (id: number) => opening('script', id) + attributes(element, ['src', 'defer', 'async', 'integrity', 'crossorigin']) + '>\n' + code + '\n</script>'
      // Written into the page a script runs at once. One that waits for the whole page moves to its end.
      if (!module && (attr(element, 'defer') !== undefined || attr(element, 'async') !== undefined)) {
        const moved = add('late', at.startOffset, at.endOffset, write)
        late += moved.text + '\n'
        edits.push({ ...moved, text: place(moved.id) })
      } else edits.push(add('block', at.startOffset, at.endOffset, write))
    }
  }
  // Styles and scripts decide how a page works. Pictures take the room that is left, small ones first.
  const pictures = all.flatMap((element) => {
    const at = element.tagName === 'img' ? element.sourceCodeLocation?.attrs?.src : undefined
    const entry = at && lookup(attr(element, 'src') ?? '', page)
    const type = entry && typeOf(entry.path)
    return at && entry && type?.startsWith('image/') ? [{ at, entry, type }] : []
  }).sort((one, other) => one.entry.file.size - other.entry.file.size)
  for (const { at, entry, type } of pictures) {
    if (!fits(entry, entry.file.size * 4 / 3)) continue
    const data = await dataUrl(entry.file, type)
    edits.push(add('image', at.startOffset, at.endOffset, (id) => imageStart(type, id) + data.slice(data.indexOf(',') + 1) + '"'))
  }
  if (late) {
    const body = all.find((element) => element.tagName === 'body')?.sourceCodeLocation?.endTag?.startOffset ?? html.length
    edits.push({ start: body, end: body, text: late })
  }

  let result = html
  for (const { start, end, text } of edits.sort((one, other) => other.start - one.start)) result = result.slice(0, start) + text + result.slice(end)
  return { html: result, pieces, joined: [...joined], missing: [...missing].filter((path) => !joined.has(path)), left: [...left] }
}

/** Puts the visitor's own tags back. A file that a repair changed stays inside the page, because the change is in there. */
export function separate(html: string, pieces: readonly Piece[]): string {
  for (const { id, kind, original, sum } of pieces) {
    if (kind === 'image') {
      const start = html.search(new RegExp('src="data:image/[\\w.+-]+;file=' + id + ';base64,'))
      const end = start < 0 ? -1 : html.indexOf('"', start + 5)
      if (end >= 0) html = html.slice(0, start) + original + html.slice(end + 1)
      continue
    }
    const [tag, start] = (['script', 'style'] as const).map((name) => [name, html.indexOf(opening(name, id))] as const).find(([, at]) => at >= 0) ?? []
    if (!tag || start === undefined) continue
    const end = html.indexOf('</' + tag + '>', start) + tag.length + 3
    if (checksum(html.slice(start, end)) !== sum) continue
    if (kind === 'block') html = html.slice(0, start) + original + html.slice(end)
    else html = (html.slice(0, start) + html.slice(end).replace(/^\n/, '')).replace(place(id), () => original)
  }
  return html
}

const ignored = /(?:^|\/)(?:node_modules|\.[^/]+)(?:\/|$)/
const mostFiles = 600

/** Files from a picker. A folder keeps its paths. */
export const fromPicker = (list: Iterable<File>): SiteFile[] => [...list]
  .map((file) => ({ path: file.webkitRelativePath || file.name, file })).filter(({ path }) => !ignored.test(path)).slice(0, mostFiles)

/** Files and folders that were dropped. The browser only hands them out while the event runs, so this must be called right away. */
export function fromDrop(data: DataTransfer): Promise<SiteFile[]> {
  const entries = [...data.items].flatMap((item) => item.webkitGetAsEntry?.() ?? [])
  if (!entries.length) return Promise.resolve(fromPicker(data.files))
  const found: SiteFile[] = []
  async function walk(entry: FileSystemEntry): Promise<void> {
    const path = entry.fullPath.replace(/^\//, '')
    if (found.length >= mostFiles || ignored.test(path)) return
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => { (entry as FileSystemFileEntry).file(resolve, reject) })
      found.push({ path, file })
      return
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader()
    // A folder comes in batches of a hundred.
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => { reader.readEntries(resolve, reject) })
      if (!batch.length) return
      for (const child of batch) await walk(child)
    }
  }
  return (async () => { for (const entry of entries) await walk(entry); return found })()
}
