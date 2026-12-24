import { describe, expect, it } from 'vitest'
import { modelStatus } from '../../../api/model'
import { RunStopped } from '../../engine/budget'
import { runSwarm } from '../../engine/coordinator'
import type { Inspection, PagePort, Task } from '../../engine/contracts'
import { strategies, unifiedDiff } from '../../engine/developer'
import { en } from '../../i18n/en'
import { zhHant } from '../../i18n/zh-Hant'
import { readableDiff } from './diff-lines'
import { createDirector, explain } from './director'
import { pack, unpack } from './pack'
import { recordPort } from './recorder'
import type { LiveCheck, LogEntry } from './types'
import { labelText, personText, sceneText, sortChecks, strategyText } from './words'

const html = '<main><h1>Test</h1><div id="choose">Choose file</div><input id="file" type="file" hidden></main>'
const task: Task = {
  id: 'upload', goal: 'Send a file',
  steps: [{ selector: '#choose', action: 'upload', value: 'notes.txt', success: { kind: 'file', selector: '#file', equals: 'notes.txt' } }],
  success: { kind: 'file', selector: '#file', equals: 'notes.txt' },
}
const seen: Inspection = { order: [{ selector: '#choose', label: 'Choose file' }] as Inspection['order'], issues: [], controls: [], forms: [] }

/** Accepts the page once a repair opens the file window, the way a browser would report it. */
const port: PagePort = {
  inspect: async () => structuredClone(seen),
  runTask: async (page) => {
    const pass = page.html.includes('control.click()')
    return { taskId: task.id, pass, hiddenFocus: [], focusPath: [], steps: [{ selector: '#choose', action: 'upload', reached: true, pass, detail: '' }] }
  },
}

async function record(signal?: AbortSignal) {
  const log: LogEntry[] = []
  const live: LiveCheck[] = []
  const outcome = await runSwarm(recordPort(port, { note: (entry) => log.push(entry), live: (check) => live.push(check) }), {
    source: { mode: 'fixture', html }, tasks: [task], signal, onEvent: (event) => log.push({ type: 'event', event }),
  })
  return { log, live, outcome }
}

describe('the played run', () => {
  it('shows only what the engine recorded, one agent at a time', async () => {
    const { log, live, outcome } = await record()
    const director = createDirector(html)
    for (const entry of log) director.push(entry)
    const { scenes } = director
    const proposals = outcome.events.filter((event) => event.type === 'developer.proposed')
    const verdicts = outcome.events.filter((event) => event.type === 'reviewer.decided')
    expect(scenes.filter((scene) => scene.kind === 'propose').map((scene) => scene.attempt?.strategy)).toEqual(proposals.map((event) => event.data.strategy))
    expect(scenes.filter((scene) => scene.kind === 'verdict').map((scene) => scene.pass)).toEqual(verdicts.map((event) => event.data.pass))
    expect(verdicts.some((event) => !event.data.pass)).toBe(true)
    // A refused card goes back to the developer before the next try.
    const refused = scenes.findIndex((scene) => scene.kind === 'verdict' && !scene.pass)
    expect(scenes[refused + 1]).toMatchObject({ kind: 'return', agent: 'developer' })
    expect(scenes[refused].reason).toEqual({ type: 'picker' })
    expect(scenes.at(-1)).toMatchObject({ kind: 'finish', html: outcome.html, totals: { passed: 1, total: 1, people: 0 } })
    expect(live.length).toBeGreaterThan(0)
  })

  it('says every step in ten words or fewer, in both languages', async () => {
    const { log } = await record()
    const director = createDirector(html)
    for (const entry of log) director.push(entry)
    for (const scene of director.scenes) {
      expect(sceneText(en, scene).split(/\s+/).length, sceneText(en, scene)).toBeLessThanOrEqual(10)
      expect(sceneText(zhHant, scene)).toMatch(/[\u4e00-\u9fff]/)
    }
  })

  it('ends without a result when stopped before the first look', async () => {
    const abort = new AbortController()
    abort.abort()
    await expect(record(abort.signal)).rejects.toBeInstanceOf(RunStopped)
  })

  it('ends on the finished task, with every step of it', async () => {
    const { log } = await record()
    const director = createDirector(html)
    for (const entry of log) director.push(entry)
    expect(director.scenes.at(-1)).toMatchObject({ kind: 'finish', replayed: { task: 'upload', steps: task.steps } })
  })

  it('keeps the cards and the visitor’s words after a second look, and after replaying the same log', async () => {
    const pictured = html.replace('<h1>', '<img id="one" src="a.png"><img id="two" src="b.png"><h1>')
    const missing = (id: string): Inspection['issues'][number] => ({ kind: 'missing-alt', selector: '#' + id, evidence: 'No words', wcag: [], rule: 'image-alt' })
    const pictures: PagePort = {
      runTask: port.runTask,
      inspect: async (page) => ({ ...structuredClone(seen), issues: ['one', 'two'].filter((id) => page.html.includes(`id="${id}" src`)).map(missing) }),
    }
    const run = async (source: string) => {
      const log: LogEntry[] = []
      const outcome = await runSwarm(recordPort(pictures, { note: (entry) => log.push(entry), live: () => {} }), {
        source: { mode: 'fixture', html: source }, tasks: [task], onEvent: (event) => log.push({ type: 'event', event }),
      })
      return { log, outcome }
    }
    const first = await run(pictured)
    const described = first.outcome.html.replace('id="one"', 'id="one" alt="A boat"')
    const second = await run(described)
    const director = createDirector(pictured)
    for (const entry of [...first.log, { type: 'words' as const, edits: [{ selector: '#one', text: 'A boat' }], html: described }, ...second.log]) director.push(entry)
    director.settle(second.outcome.remaining)
    const { scenes } = director
    expect(scenes.filter((scene) => scene.kind === 'start')).toHaveLength(1)
    expect(scenes.filter((scene) => scene.kind === 'finish')).toHaveLength(1)
    expect(sceneText(en, scenes.find((scene) => scene.kind === 'words')!)).toBe('You described one picture.')
    const { cards, html: ending } = scenes.at(-1)!
    expect(ending).toBe(second.outcome.html)
    expect(cards.map(({ selector, place, words }) => ({ selector, place, words }))).toEqual(expect.arrayContaining([
      { selector: '#one', place: 'done', words: 'A boat' }, { selector: '#two', place: 'person', words: undefined }, { selector: '#choose', place: 'done', words: undefined },
    ]))
    // The repair from the first run keeps its record.
    expect(cards.find((card) => card.selector === '#choose')?.attempts.at(-1)?.passed).toBe(true)
  })

  it('turns the failing check into one plain reason', () => {
    const check = (name: string, detail: string) => [{ name, pass: false, detail }]
    expect(explain(check('Previously working steps', '#a, #b'), undefined)).toEqual({ type: 'broke', count: 2 })
    expect(explain(check('No new axe violations', 'label #a'), undefined)).toEqual({ type: 'new-problems', count: 1 })
    expect(explain(check('Text entry', '#a'), undefined)).toEqual({ type: 'text-entry' })
    expect(explain(check('State styles', '#a'), undefined)).toEqual({ type: 'state-hidden' })
    expect(explain(check('Page scripts', 'x is not defined'), undefined)).toEqual({ type: 'script-broke' })
    expect(explain(check('Target task or check', 'One key press does more than one click would at #a (enter).'), undefined)).toEqual({ type: 'repeats' })
    expect(explain(undefined, { selector: '#a', action: 'enter', reached: false, pass: false, detail: '' })).toEqual({ type: 'skipped' })
  })
})

describe('storage and status', () => {
  it('stores many versions of one page in little room and restores them exactly', () => {
    const page = '<p>' + 'words '.repeat(4000) + '</p>'
    const versions = Array.from({ length: 12 }, (_, index) => page.replace('words', '<b id="n' + index + '">words</b>'))
    const run = { source: page, versions, note: 'short', again: versions[3] }
    const packed = pack(run)
    expect(unpack(packed)).toEqual(run)
    expect(packed.length).toBeLessThan(page.length * 1.5)
  })

  it('stores a very long line once, even where a code change repeats it with other text on both sides', () => {
    const comment = '<!--' + Array.from({ length: 30_000 }, (_, n) => n.toString(36)).join(' ') + '-->'
    const page = (n: number) => '<h1>Page</h1>\n<p>' + n + '</p>\n' + comment + '\n<footer>' + n + '</footer>\n'
    const diff = (n: number) => '--- page\n+++ page\n-<p>0</p>\n+<p>' + n + '</p>\n ' + comment + '\n-<footer>0</footer>\n+<footer>' + n + '</footer>\n'
    const run = { pages: [0, 1, 2, 3].map(page), diffs: [1, 2, 3].map(diff) }
    const packed = pack(run)
    expect(unpack(packed)).toEqual(run)
    expect(packed.length).toBeLessThan(comment.length * 1.1)
  })

  it('reports GPT as available only with a key, and never returns the key', async () => {
    expect(await modelStatus({}).json()).toEqual({ enabled: false })
    expect(await modelStatus({ credential: 'secret-value', model: 'bad name!' }).json()).toEqual({ enabled: false })
    const text = await modelStatus({ credential: 'secret-value' }).text()
    expect(JSON.parse(text)).toMatchObject({ enabled: true })
    expect(text).not.toContain('secret-value')
  })
})

describe('dictionaries', () => {
  const shape = (value: unknown): unknown => typeof value === 'object' && value !== null
    ? Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, entry]) => [key, shape(entry)])) : typeof value
  it('have the same entries in both languages', () => expect(shape(zhHant)).toEqual(shape(en)))
  it('describe every repair rule of the engine in ten words or fewer', () => {
    for (const { id, ...rule } of strategies) {
      for (const strategy of [id, ...('outline' in rule ? [id + '-with-visible-focus'] : [])]) {
        expect(strategyText(en, strategy), strategy).not.toBe(en.strategyFallback)
        expect(strategyText(en, strategy).split(/\s+/).length, strategyText(en, strategy)).toBeLessThanOrEqual(10)
        expect(strategyText(zhHant, strategy), strategy).not.toBe(zhHant.strategyFallback)
      }
    }
    expect(strategyText(en, 'something-new')).toBe(en.strategyFallback)
  })
  it('explain open checks without showing engine sentences as names', () => {
    const description = 'The mouse action also failed. Confirm the workflow.'
    expect(personText(zhHant, { description, reason: 'uncertain' }).title).toBe(zhHant.result.peopleMouse[0])
    expect(personText(en, { description: 'A page script failed in the preview: x is not defined', reason: 'uncertain', code: 'script-error' })).toMatchObject({ detail: 'x is not defined' })
    expect(personText(en, { description: 'Quiet hours', reason: 'no-observed-effect' })).toMatchObject({ title: 'Quiet hours', fromPage: true })
  })
  it('add up what a check never got to, each part once', () => {
    const check = (code: 'time-budget' | 'candidate-limit', description: string) => ({ reason: 'uncertain' as const, code, description })
    const checks = [
      check('time-budget', '39 controls were not tried before the time for exploring ran out.'),
      check('time-budget', '1 task could not be replayed in time.'),
      check('time-budget', 'The run was cancelled with 0 findings not processed.'),
      check('candidate-limit', '4 more elements that may react to a click were not tried.'),
      check('candidate-limit', '2 further screens opened by a control were not explored.'),
      { reason: 'no-observed-effect' as const, description: 'Quiet hours', selector: '#quiet' },
    ]
    const { people, untried } = sortChecks(en, checks)
    expect(untried).toEqual(['39 controls not tried', '1 action not repeated with the keyboard'])
    expect(people.map(({ check: { description }, parts }) => [description, parts])).toEqual([
      [checks[3].description, ['4 more places that may react to a click', '2 more views that a control opens']], ['Quiet hours', []],
    ])
    expect(sortChecks(zhHant, checks).untried[0]).toBe('還有 39 個控制項沒試')
    // A sentence the interface does not know yet still says that something is open.
    expect(sortChecks(en, [check('time-budget', 'Something new.')]).untried).toEqual(['Some parts were not checked.'])
  })
  it('name controls that arrive without a name', () => {
    expect(labelText(en, 'img')).toBe('Picture')
    expect(labelText(zhHant, 'Send photo')).toBe('Send photo')
  })
})

describe('the code change', () => {
  const picture = 'data:image/png;base64,' + 'A'.repeat(5000)
  it('shows what changed on a page saved as one long line', () => {
    const page = (words: string) => '<main><h1>Boats</h1>' + '<p>Text</p>'.repeat(200) + '<img src="' + picture + '"' + words + '><p>End</p></main>'
    const lines = readableDiff(unifiedDiff(page(''), page(' alt="A teal boat"')))
    expect(lines).toEqual(['@@ -1,1 +1,1 @@', ' …', ' </p>', '-<img src="data:image/png…">', '+<img src="data:image/png…" alt="A teal boat">', ' …'])
  })
  it('leaves readable lines as they are', () => {
    expect(readableDiff(unifiedDiff('<p>a</p>\n<div>b</div>\n', '<p>a</p>\n<button>b</button>\n')))
      .toEqual(['@@ -1,2 +1,2 @@', ' <p>a</p>', '-<div>b</div>', '+<button>b</button>'])
  })
})
