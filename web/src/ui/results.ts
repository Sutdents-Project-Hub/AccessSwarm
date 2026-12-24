import { z } from 'zod/mini'

/*
 * Reads the committed benchmark files and arranges them. Nothing on the Results screen is typed by hand:
 * page sets, engine versions, methods and scores all come from the files.
 * A file in another shape is not drawn, but it stays downloadable.
 */
const share = z.object({ numerator: z.number(), denominator: z.number() })
const names = z.array(z.string())
const report = z.object({
  method: z.string(), tasks: share, detected: names, repaired: names, confirmed: z.optional(names),
  newViolations: z.array(z.unknown()), brokenSteps: z.array(z.unknown()),
  attempts: z.array(z.unknown()), handoffs: z.array(z.unknown()), manualChecks: z.optional(z.array(z.unknown())),
  effort: z.optional(z.array(z.object({ before: z.object({ keys: z.number() }), after: z.object({ keys: z.number() }) }))),
})
const page = z.object({
  id: z.string(), seeded: names, reports: z.array(report),
  originalKeyboard: z.array(z.object({ pass: z.boolean() })),
})
const benchmark = z.object({
  set: z.string(), round: z.optional(z.number()), group: z.optional(z.string()),
  independent: z.optional(z.boolean()),
  started: z.string(), engineSha256: z.string(), chromium: z.string(), pages: z.array(page),
})
export type Benchmark = z.infer<typeof benchmark>
type Page = Benchmark['pages'][number]

/** `already` pages worked before any repair. `lost` pages worked before and stopped working. */
export type PageState = 'already' | 'finished' | 'stuck' | 'lost'
export interface PageResult {
  id: string
  state: PageState
  /** Keys pressed for the whole task. `before` is missing when the task could not be finished then. */
  keys?: { before?: number; after?: number }
}
export interface MethodRow {
  method: string
  pages: PageResult[]
  already: number
  finished: number
  /** Pages that did not work before any repair. */
  blocked: number
  seeded: number
  found: number
  /** No longer reported by a second scan. */
  removed: number
  /** Removed and confirmed. Barriers that blocked a task need real keys for that, others a second scan. */
  fixed: number
  /** False when the file only has the second scan. */
  confirmed: boolean
  tries: number
  people: number
  harm: number
}
export interface VersionRun {
  version: number
  hash: string
  started: string
  chromium: string
  /** Only the first meeting with pages from the unseen set says something about new pages. */
  independent: boolean
  /** How often this version ran on these pages, and whether every run agreed. */
  runs: number
  agreed: boolean
  rows: MethodRow[]
}
export interface PageGroup {
  key: string
  set: string
  round?: number
  pages: number
  versions: VersionRun[]
}
export interface Meeting { group: PageGroup; run: VersionRun }
export interface Results {
  groups: PageGroup[]
  /** Runs on pages the engine had not met before, oldest first. Only these say something about new pages. */
  meetings: Meeting[]
  current: number
}

const allPassed = (tasks: { numerator: number; denominator: number }) => tasks.denominator > 0 && tasks.numerator === tasks.denominator

function rowFor(pages: Page[], method: string): MethodRow {
  const row: MethodRow = { method, pages: [], already: 0, finished: 0, blocked: 0, seeded: 0, found: 0, removed: 0, fixed: 0, confirmed: true, tries: 0, people: 0, harm: 0 }
  for (const entry of pages) {
    const result = entry.reports.find((candidate) => candidate.method === method)
    if (!result) continue
    const before = entry.originalKeyboard.length > 0 && entry.originalKeyboard.every((task) => task.pass)
    const after = allPassed(result.tasks)
    const state: PageState = before ? (after ? 'already' : 'lost') : after ? 'finished' : 'stuck'
    const effort = result.effort?.[0]
    row.pages.push({ id: entry.id, state, ...(effort && { keys: { ...(before && { before: effort.before.keys }), ...(after && { after: effort.after.keys }) } }) })
    if (state === 'already') row.already++
    if (state === 'finished') row.finished++
    if (!before) row.blocked++
    row.seeded += entry.seeded.length
    row.found += result.detected.length
    row.removed += result.repaired.length
    row.fixed += (result.confirmed ?? result.repaired).length
    row.confirmed &&= result.confirmed !== undefined
    row.tries += result.attempts.length
    row.people += result.handoffs.length + (result.manualChecks?.length ?? 0)
    row.harm += result.newViolations.length + result.brokenSteps.length
  }
  return row
}

const order = ['scanner', 'single-pass', 'single-pass-best']
/** Baselines first and the swarm last. A method this screen has never heard of still gets a row. */
const rank = (method: string) => method.startsWith('swarm') ? 100 + method.length : order.includes(method) ? order.indexOf(method) : 50

/** The weak single pass stays in the numbers. The chart shows the fair rival whenever a file has one. */
export const charted = (rows: MethodRow[]) => rows.some((row) => row.method === 'single-pass-best') ? rows.filter((row) => row.method !== 'single-pass') : rows

/**
 * The fingerprint also covers the benchmark runner. These two differ only there, so they are one version.
 * See "Reproduction" in docs/evaluation.md.
 */
const sameEngine: Record<string, string> = {
  '45a1b6dc03a01687e2cc606da6a36cf478eb4e6d4c575fdf343279b1d12a4c96': '09021d73653a67a5b046f456fbef1bab50d7f6e278f37fc3101551dddb2b0b48',
}

const fingerprint = (rows: MethodRow[]) => JSON.stringify(rows.map((row) => [row.method, row.pages.map((entry) => entry.state)]))

export function arrange(files: readonly Benchmark[]): Results {
  const runs = files.map((file) => ({ ...file, engineSha256: sameEngine[file.engineSha256] ?? file.engineSha256 }))
    .sort((left, right) => left.started.localeCompare(right.started))
  const hashes = [...new Set(runs.map((run) => run.engineSha256))]
  const groups: { ids: Set<string>; runs: { file: Benchmark; pages: Page[] }[] }[] = []
  // Small sets first, so a combined file is split into the sets it was made from.
  for (const file of [...runs].sort((left, right) => left.pages.length - right.pages.length)) {
    let rest = file.pages
    for (const group of groups) {
      const own = rest.filter((entry) => group.ids.has(entry.id))
      if (own.length !== group.ids.size) continue
      group.runs.push({ file, pages: own })
      rest = rest.filter((entry) => !group.ids.has(entry.id))
    }
    if (rest.length) groups.push({ ids: new Set(rest.map((entry) => entry.id)), runs: [{ file, pages: rest }] })
  }
  const arranged = groups.map((group): PageGroup => {
    const met = group.runs.sort((left, right) => left.file.started.localeCompare(right.file.started))
    const first = met[0].file
    const unseen = met.find(({ file }) => file.set !== 'development')?.file ?? first
    const versions = [...new Set(met.map(({ file }) => file.engineSha256))].map((hash): VersionRun => {
      const same = met.filter(({ file }) => file.engineSha256 === hash)
      const rowsOf = ({ file, pages }: (typeof same)[number]) => [...new Set(file.pages.flatMap((entry) => entry.reports.map(({ method }) => method)))]
        .map((method) => rowFor(pages, method))
      const rows = new Map(same.flatMap((run) => rowsOf(run).map((row) => [row.method, row] as const)))
      const latest = same.at(-1)!.file
      const complete = same.map(rowsOf).filter((entry) => entry.length === rows.size)
      return {
        version: hashes.indexOf(hash) + 1, hash, started: latest.started, chromium: latest.chromium, runs: same.length,
        independent: same.some(({ file }) => file === first && file.set !== 'development' && file.independent !== false),
        agreed: new Set(complete.map(fingerprint)).size < 2,
        rows: [...rows.values()].sort((left, right) => rank(left.method) - rank(right.method)),
      }
    }).sort((left, right) => left.version - right.version)
    return { key: [...group.ids].join(' '), set: unseen.set, round: met.map(({ file }) => file.round).find((round) => round !== undefined), pages: group.ids.size, versions }
  })
  const byStart = (left: VersionRun, right: VersionRun) => left.started.localeCompare(right.started)
  arranged.sort((left, right) => Number(right.set === 'development') - Number(left.set === 'development') || byStart(left.versions[0], right.versions[0]))
  const meetings = arranged.flatMap((group) => group.versions.filter((run) => run.independent).map((run) => ({ group, run })))
    .sort((left, right) => byStart(left.run, right.run))
  return { groups: arranged, meetings, current: hashes.length }
}

export const readBenchmark = (data: unknown): Benchmark | undefined => {
  const parsed = benchmark.safeParse(data)
  return parsed.success ? parsed.data : undefined
}

export interface ResultFile { name: string; url: string }
// Small files must not become `data:` addresses, which the public security policy refuses to load.
const urls = import.meta.glob<string>('../../bench/results/*.json', { query: '?url&no-inline', import: 'default', eager: true })
export const resultFiles: ResultFile[] = Object.entries(urls)
  .map(([path, url]) => ({ name: path.split('/').at(-1)!, url })).sort((left, right) => left.name.localeCompare(right.name))

export async function loadResults(signal: AbortSignal): Promise<Results> {
  const files = await Promise.all(resultFiles.map(async ({ name, url }) => {
    const response = await fetch(url, { signal })
    if (!response.ok) throw new Error('Could not read ' + name)
    return readBenchmark(await response.json())
  }))
  return arrange(files.filter((file) => file !== undefined))
}

export const isModelMethod = (method: string) => method.includes('model')
