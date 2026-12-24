import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { arrange, charted, readBenchmark } from './results'
import type { Benchmark } from './results'

const share = (numerator: number, denominator: number) => ({ numerator, denominator })
const makePage = (id: string, before: boolean, after: boolean, extra: Partial<Benchmark['pages'][number]['reports'][number]> = {}): Benchmark['pages'][number] => ({
  id, seeded: ['failed-submit #send'], originalKeyboard: [{ pass: before }],
  reports: [
    { method: 'swarm', tasks: share(Number(after), 1), detected: ['failed-submit #send'], repaired: after ? ['failed-submit #send'] : [], newViolations: [], brokenSteps: [], attempts: [1, 2], handoffs: [], effort: [{ before: { keys: 9 }, after: { keys: 5 } }], ...extra },
    { method: 'scanner', tasks: share(Number(before), 1), detected: [], repaired: [], newViolations: [], brokenSteps: [], attempts: [], handoffs: [] },
  ],
})
const file = (hash: string, started: string, pages: Benchmark['pages'], more: Partial<Benchmark> = {}): Benchmark =>
  ({ set: 'development', started, engineSha256: hash, chromium: '1', pages, ...more })

describe('arranging result files', () => {
  it('keeps pages that already worked apart from pages a repair finished', () => {
    const { groups } = arrange([file('one', '2026-01-01', [makePage('a', true, true), makePage('b', false, true), makePage('c', false, false), makePage('d', true, false)])])
    const swarm = groups[0].versions[0].rows.find((row) => row.method === 'swarm')!
    expect(swarm.pages.map(({ state }) => state)).toEqual(['already', 'finished', 'stuck', 'lost'])
    expect(swarm).toMatchObject({ already: 1, finished: 1, blocked: 2, confirmed: false })
    // Keys pressed on a task that never finished would look like an improvement.
    expect(swarm.pages.map(({ keys }) => keys)).toEqual([{ before: 9, after: 5 }, { after: 5 }, {}, { before: 9 }])
    expect(groups[0].versions[0].rows.map((row) => row.method)).toEqual(['scanner', 'swarm'])
  })

  it('splits a combined file into the sets it was made from and counts repeated runs', () => {
    const first = [makePage('a', false, true), makePage('b', false, true)]
    const second = [makePage('c', false, false)]
    const { groups, current } = arrange([
      file('two', '2026-01-03', [...first, ...second]), file('one', '2026-01-01', first), file('one', '2026-01-02', second), file('two', '2026-01-04', first),
    ])
    expect(current).toBe(2)
    expect(groups.map((group) => [group.pages, group.versions.map((run) => [run.version, run.runs, run.agreed])])).toEqual([
      [2, [[1, 1, true], [2, 2, true]]], [1, [[1, 1, true], [2, 1, true]]],
    ])
  })

  it('says so when two runs of one version disagree', () => {
    const { groups } = arrange([file('one', '2026-01-01', [makePage('a', false, true)]), file('one', '2026-01-02', [makePage('a', false, false)])])
    expect(groups[0].versions[0]).toMatchObject({ runs: 2, agreed: false })
    expect(groups[0].versions[0].rows.at(-1)!.finished).toBe(0)
  })

  it('counts only the first run on unseen pages as a meeting', () => {
    const unseen = [makePage('x', false, false), makePage('y', true, true)]
    const old = file('one', '2026-01-01', unseen, { set: 'heldout' })
    const again = file('two', '2026-01-02', unseen, { set: 'heldout', round: 1 })
    const fresh = file('two', '2026-01-04', [makePage('z', false, true)], { set: 'heldout', round: 2 })
    const others = file('two', '2026-01-05', [makePage('w', false, true)], { set: 'others' })
    const practice = file('two', '2026-01-03', [makePage('p', false, true)])
    const { meetings, groups } = arrange([others, again, practice, fresh, old])
    expect(meetings.map(({ group, run }) => [group.set, group.round, run.version])).toEqual([['heldout', 1, 1], ['heldout', 2, 2], ['others', undefined, 2]])
    expect(groups[0].set).toBe('development')
    expect(arrange([{ ...fresh, independent: false }]).meetings).toEqual([])
  })

  it('orders versions by age even when an old one ran again later', () => {
    const page = [makePage('a', false, true)]
    const { groups } = arrange([file('one', '2026-01-01', [makePage('b', false, true)]), file('two', '2026-01-02', page), file('one', '2026-01-03', page)])
    expect(groups.find((group) => group.key === 'a')!.versions.map((run) => run.version)).toEqual([1, 2])
  })

  it('charts the strong single pass instead of the weak one and never drops both', () => {
    const page = makePage('a', false, true)
    page.reports.push({ ...page.reports[0], method: 'single-pass' })
    const names = (data: Benchmark) => charted(arrange([data]).groups[0].versions[0].rows).map((row) => row.method)
    expect(names(file('one', '2026-01-01', [page]))).toEqual(['scanner', 'single-pass', 'swarm'])
    page.reports.push({ ...page.reports[0], method: 'single-pass-best' })
    expect(names(file('one', '2026-01-01', [page]))).toEqual(['scanner', 'single-pass-best', 'swarm'])
  })

  it('shows methods it has never heard of between the baselines and the swarm', () => {
    const page = makePage('a', false, true)
    page.reports.push({ ...page.reports[0], method: 'best-single' }, { ...page.reports[0], method: 'swarm-model' })
    expect(arrange([file('one', '2026-01-01', [page])]).groups[0].versions[0].rows.map((row) => row.method)).toEqual(['scanner', 'best-single', 'swarm', 'swarm-model'])
  })

  it('adds up to the summary stored in every committed file', () => {
    const folder = new URL('../../bench/results/', import.meta.url)
    let drawn = 0
    for (const name of readdirSync(folder).filter((entry) => entry.endsWith('.json'))) {
      const raw = JSON.parse(readFileSync(new URL(name, folder), 'utf8')) as { summary?: { method: string; keyboardTasksFinished: { numerator: number }; seededFound: { numerator: number }; seededRepaired: { numerator: number }; confirmedRepaired?: { numerator: number }; attempts: number }[] }
      const data = readBenchmark(raw)
      if (!data || !raw.summary) continue
      drawn++
      const rows = arrange([data]).groups.flatMap((group) => group.versions[0].rows)
      for (const total of raw.summary) {
        const own = rows.filter((row) => row.method === total.method)
        const sum = (pick: (row: (typeof own)[number]) => number) => own.reduce((all, row) => all + pick(row), 0)
        expect([name, sum((row) => row.already + row.finished), sum((row) => row.found), sum((row) => row.removed), sum((row) => row.fixed), sum((row) => row.tries)])
          .toEqual([name, total.keyboardTasksFinished.numerator, total.seededFound.numerator, total.seededRepaired.numerator, (total.confirmedRepaired ?? total.seededRepaired).numerator, total.attempts])
      }
    }
    expect(drawn).toBeGreaterThan(0)
  })
})
