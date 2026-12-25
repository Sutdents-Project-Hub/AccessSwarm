import { readFileSync, readdirSync } from 'node:fs'
import { parse } from 'parse5'
import { describe, expect, it, vi } from 'vitest'
import type { Barrier, BarrierKind, Inspection, ManualCheck, PagePort, Source, Task, TaskResult } from '../src/engine/contracts'
import { runSwarm } from '../src/engine/coordinator'
import { proposeBest, proposeRule, strategies } from '../src/engine/developer'
import { commonEffects, includesEffect } from '../src/engine/effect-match'
import { effortNotes } from '../src/engine/effort'
import { explore } from '../src/engine/explorer'
import { focusSelector } from '../src/engine/hover'
import { applyEdits } from '../src/engine/model'
import { elements, preparePage, sourceChecks } from '../src/engine/page/html'
import { contrastRatio, readableColour } from '../src/engine/repair/contrast'
import { idSelector } from '../src/engine/selector'
import { hasEvidence, verificationStatusFor } from '../src/engine/verification'
import { walkToControl } from '../src/engine/walker'
import type { Walk } from '../src/engine/walker'

const page = (body: string, head = ''): Source => ({ mode: 'user',
  html: '<!doctype html><html lang="en"><head><title>Test</title>' + head + '</head><body><main>' + body + '</main></body></html>' })
const barrier = (kind: BarrierKind, selector: string, more: Partial<Barrier> = {}): Barrier => ({
  id: kind + ' ' + selector, kind, selector, severity: 'blocks', wcag: [], who: ['keyboard'], evidence: '', taskIds: [], ...more,
})
const empty: Inspection = { order: [], issues: [], controls: [], forms: [] }

/** One case per repair rule, so that the scan below sees everything the engine can write. */
const cases: [Source, Barrier][] = [
  [page('<div id="a">Open</div>'), barrier('unreachable-control', '#a')],
  [page('<button id="a" tabindex="-1">Open</button>'), barrier('unreachable-control', '#a', { handledKeys: ['enter', 'space'] })],
  [page('<h2 id="a">Open</h2>'), barrier('unreachable-control', '#a')],
  [page('<div id="a" tabindex="0" role="button">Open</div>'), barrier('failed-activation', '#a', { handledKeys: ['enter'] })],
  [page('<label id="a" for="f">Photo</label><input id="f" type="file" hidden>'), barrier('click-only-upload', '#a')],
  [page('<ul id="list"></ul>'), barrier('unreachable-control', '#row', { pattern: '#list .row' })],
  [page('<input id="a">'), barrier('custom-select', '#a', { textEntry: true })],
  [page('<div id="a">Menu<ul><li><a href="#x">One</a></li></ul></div>'), barrier('hover-menu', '#a', { hoverRepair: {
    selector: '#a:hover ul', declarations: 'display: block;', rules: [{ selector: '#a:hover ul', declarations: 'display: block;' }] } })],
  [page('<figure><img id="a" src="data:image/png;base64,"><figcaption>Harbour</figcaption></figure>'), barrier('missing-alt', '#a')],
  [page('<div><span id="t">Phone</span><input id="a"></div>'), barrier('missing-label', '#a', { nearbyText: { selector: '#t', text: 'Phone' } })],
  [page('<div id="t">Phone <input id="a"></div>'), barrier('missing-label', '#a', { nearbyText: { selector: '#t', text: 'Phone', bare: true } })],
  [page('<div><label id="t">Phone</label><input id="a"></div>'), barrier('missing-label', '#a', { nearbyText: { selector: '#t', text: 'Phone' } })],
  [page('<input id="a" placeholder="Your city">'), barrier('missing-label', '#a')],
  [page('<p id="a">Error</p>'), barrier('silent-error', '#a')],
  [page('<p id="a">Small</p>'), barrier('very-small-text', '#a')],
  [page('<button id="a">Go</button>'), barrier('removed-focus-ring', '#a')],
  [page('<p id="a">Pale</p>', '<style>p { color: #aaa; }</style>'), barrier('low-contrast', '#a', {
    contrast: { foreground: '#aaaaaa', background: '#ffffff', required: 4.5, rule: { sheet: 0, index: 0, selector: 'p' } } })],
  [page('<p id="a">Pale</p>'), barrier('low-contrast', '#a', { contrast: { foreground: '#aaaaaa', background: '#ffffff', required: 4.5 } })],
  [page('<i id="a" title="Late"></i>'), barrier('colour-only-status', '#a')],
  [page('<textarea id="a"></textarea>'), barrier('focus-trap', '#a', { trap: { selector: '#a', reason: 'refocused' } })],
  [page('<textarea id="a"></textarea>'), barrier('focus-trap', '#a', { trap: { selector: '#a', reason: 'cancelled', undisclosed: true } })],
  [page('<div role="dialog"><button id="a">Close</button></div>'), barrier('focus-trap', '#a')],
  [page('<ol id="list"><li draggable="true">One</li><li draggable="true" id="a">Two</li></ol>'), barrier('drag-only-ordering', '#a')],
]

function everyPatch([source, card]: [Source, Barrier]) {
  const patches = []
  const tried = new Set<string>()
  for (let patch = proposeRule(source, card, 1, tried); patch; patch = proposeRule(source, card, 1, tried)) {
    patches.push(patch)
    tried.add(patch.strategy)
    const outlined = proposeRule(source, card, 1, tried, { focusLost: patch.strategy })
    if (outlined?.strategy.endsWith('-with-visible-focus')) { patches.push(outlined); tried.add(outlined.strategy) }
  }
  return patches
}

describe('the walk and the review do not depend on what a repair leaves behind', () => {
  const patches = cases.flatMap((entry) => everyPatch(entry).map((patch) => ({ patch, source: entry[0] })))
  const files = ['src/engine/walker.ts', 'src/engine/explorer.ts', 'src/engine/reviewer.ts', 'src/engine/presses.ts', 'src/engine/review-evidence.ts', 'src/engine/verification.ts',
    'src/engine/effect-match.ts', 'src/engine/effort.ts', 'cli/browser.ts', 'cli/browser-entry.ts',
    ...readdirSync('src/engine/page').map((name) => 'src/engine/page/' + name)]
  const readers = files.map((file) => ({ file, code: readFileSync(file, 'utf8') }))

  it('exercises every rule', () => {
    const used = new Set(patches.map(({ patch }) => patch.strategy))
    for (const { id } of strategies) expect(used, id).toContain(id)
    expect(used).toContain('bind-rendered-control')
    expect(used).toContain('mirror-click-on-keyboard-with-visible-focus')
  })

  it('writes standard attributes only, in markup and from scripts', () => {
    // Every name here has a meaning for browsers or assistive technology without this engine.
    const standard = /^(?:id|for|type|role|tabindex|style|alt|nonce|aria-(?:label|labelledby|describedby|live|atomic))$/
    const written = new Set<string>()
    for (const { patch, source } of patches) {
      const count = (html: string) => {
        const names = new Map<string, number>()
        for (const node of elements(parse(html))) for (const { name } of node.attrs) names.set(name, (names.get(name) ?? 0) + 1)
        return names
      }
      const before = count(source.html)
      for (const [name, number] of count(patch.after)) if (number > (before.get(name) ?? 0)) written.add(name)
      const added = patch.after.split('\n').filter((line) => !source.html.includes(line)).join('\n')
      for (const [, name] of added.matchAll(/(?:setAttribute|toggleAttribute)\(\s*['"]([^'"]+)/g)) written.add(name)
      expect(added, patch.strategy).not.toMatch(/dataset|classList|className|setAttributeNS|window\.\w+\s*=[^=]/)
    }
    expect(written.size).toBeGreaterThan(5)
    expect([...written].filter((name) => !standard.test(name))).toEqual([])
  })

  it('never looks for a rule name, a generated id or a comment of a repair', () => {
    const marks = new Set(patches.map(({ patch }) => patch.strategy))
    for (const { patch, source } of patches) {
      const known = new Set(elements(parse(source.html)).flatMap((node) => node.attrs.filter(({ name }) => name === 'id').map(({ value }) => value)))
      for (const node of elements(parse(patch.after))) for (const { name, value } of node.attrs) if (name === 'id' && !known.has(value)) marks.add(value.replace(/-\d+$/, ''))
      for (const [, note] of patch.after.matchAll(/(?:\/\/|\/\*)\s*([A-Z][^\n*]{8,}?)(?:\*\/|\n)/g)) marks.add(note.trim())
    }
    marks.delete('field')
    expect(marks.size).toBeGreaterThan(strategies.length)
    for (const { file, code } of readers) {
      for (const mark of marks) expect(code.includes(mark), file + ' mentions "' + mark + '"').toBe(false)
      expect(code, file).not.toMatch(/data-tab-exit|from '[^']*(?:developer|\/repair\/)/)
    }
  })
})

describe('keys that a page already handles', () => {
  const card = (handledKeys: Barrier['handledKeys'], more: Partial<Barrier> = {}) => barrier('failed-activation', '#a', { ...(handledKeys && { handledKeys }), ...more })
  const button = page('<div id="a" tabindex="0" role="button">Open</div>')
  const bound = (source: Source, card: Barrier) => everyPatch([source, card]).flatMap(({ after }) => /^ {4}(\{"selector".*\}),$/m.exec(after)?.[1] ?? [])
    .map((entry) => (JSON.parse(entry) as { keys?: string[] }).keys)

  it('adds only the key that is missing', () => {
    for (const keys of bound(button, card(['enter']))) expect(keys).toEqual([' '])
    for (const keys of bound(button, card(['space']))) expect(keys).toEqual(['Enter'])
    for (const keys of bound(button, card(undefined))) expect(keys).toBeUndefined()
    for (const keys of bound(page('<ul id="list"></ul>'), card(['enter'], { selector: '#row', pattern: '#list .row' }))) expect(keys).toEqual([' '])
    expect(bound(button, card(['enter'])).length).toBeGreaterThan(0)
    expect(bound(page('<ul id="list"></ul>'), card(['enter'], { selector: '#row', pattern: '#list .row' })).length).toBeGreaterThan(0)
  })

  it('adds no key handler when both keys work or when Enter is all a link needs', () => {
    expect(bound(page('<div id="a">Open</div>'), card(['enter', 'space']))).toEqual([])
    expect(bound(page('<span id="a" role="link">Open</span>'), card(['enter']))).toEqual([])
  })

  it('does not offer a tab stop alone for a control that ignores one of the keys', () => {
    const strategies = (handledKeys: Barrier['handledKeys']) => everyPatch([page('<div id="a">Open</div>'), card(handledKeys)]).map(({ strategy }) => strategy)
    expect(strategies(['enter'])).not.toContain('add-focus-semantics')
    expect(strategies(['enter', 'space'])).toContain('add-focus-semantics')
  })

  it('gives a native control its tab stop back, unless the page ignores its keys', () => {
    const strategies = (handledKeys: Barrier['handledKeys']) => everyPatch([page('<button id="a" tabindex="-1">Open</button>'), card(handledKeys)]).map(({ strategy }) => strategy)
    expect(strategies(['enter', 'space'])).toEqual(['restore-tab-stop', 'restore-tab-stop-with-visible-focus'])
    expect(strategies([])).not.toContain('restore-tab-stop')
  })
})

describe('what the preview adds to a page', () => {
  const options = { nonce: 'n', parentOrigin: 'https://host.invalid', agent: '/* agent */' }
  const limit = 1024 * 1024
  const filled = (bytes: number, letter = 'a') => {
    const start = page('<h1>Test</h1>').html
    const room = bytes - Buffer.byteLength(start) - 7
    return start + '<!--' + letter.repeat(Math.floor(room / Buffer.byteLength(letter))) + '-->'
  }

  it('does not count towards the size limit of the page', () => {
    const companion = '<script>/* ' + 'x'.repeat(5000) + ' */</script>'
    for (const html of [filled(1_048_500), filled(limit), filled(limit, '字')]) {
      const prepared = preparePage({ mode: 'user', html }, { ...options, companion }).html
      expect(prepared).toContain(companion)
      expect(Buffer.byteLength(prepared)).toBeGreaterThan(limit)
    }
    expect(() => preparePage({ mode: 'user', html: filled(limit) + 'a' }, options)).toThrow()
  })

  it('joins the host script behind the agent and before the scripts of the page', () => {
    const { html } = preparePage(page('<p>Text</p><script>/* own */</script>', '<script>/* first */</script>'), { ...options, companion: '<script>/* companion */</script>' })
    const places = ['/* agent */', '/* companion */', '/* first */', '/* own */'].map((mark) => html.indexOf(mark))
    expect(places).toEqual([...places].sort((left, right) => left - right))
    expect(places[0]).toBeGreaterThan(0)
  })
})

describe('leaving a field that keeps the Tab key', () => {
  /** A text field that indents on Tab, followed by a button. `exit` lets Escape release it, `hint` is what the page says. */
  async function walk({ exit, hint, escapeFirst }: { exit: boolean; hint: boolean; escapeFirst?: boolean }) {
    let active: string | null = '#text'
    let released = false
    let typed = 0
    const log: Walk = { path: [], keys: 0 }
    const reached = await walkToControl({
      position: async () => ({ active, reached: active === '#send', segmented: false, textEntry: active === '#text',
        exitHint: hint && active === '#text', ...(escapeFirst && active === '#text' && { escapeFirst }), stops: ['#text', '#send'], expected: true }),
      tab: async () => {
        if (active !== '#text' || released) { active = active === null ? '#text' : active === '#text' ? '#send' : null; return false }
        typed++
        return true
      },
      escape: async () => { released = exit },
      arrow: async () => {},
      restart: async () => { active = null },
    }, log)
    return { reached, typed, keys: log.keys, trap: log.trap }
  }
  it('is a trap when no key leaves, whatever the page says', async () => {
    for (const escapeFirst of [undefined, true]) {
      expect(await walk({ exit: false, hint: true, escapeFirst })).toMatchObject({ reached: false, trap: { selector: '#text', reason: 'cancelled' } })
    }
  })
  it('is a trap when an exit exists but nothing visible explains it', async () => {
    expect(await walk({ exit: true, hint: false })).toMatchObject({ reached: false, trap: { selector: '#text', undisclosed: true } })
  })
  it('passes when the page explains the exit, and follows the text before typing into the field', async () => {
    expect(await walk({ exit: true, hint: true })).toMatchObject({ reached: true, typed: 1 })
    expect(await walk({ exit: true, hint: true, escapeFirst: true })).toEqual({ reached: true, typed: 0, keys: 2, trap: undefined })
  })
})

describe('a pass needs evidence', () => {
  const button = { selector: '#go', tag: 'button', type: 'button', role: '', label: 'Go', form: null, href: null, disabled: false,
    required: false, options: [], behaviorExcluded: false }
  const port = (inspection: Partial<Inspection>): PagePort => ({
    async inspect() { return structuredClone({ ...empty, ...inspection }) },
    async observeClick() { return { effects: ['focus:#x'], controls: [] } },
    async runTask(_, task) {
      return { taskId: task.id, pass: true, focusPath: [], hiddenFocus: [],
        steps: task.steps.map(({ selector, action }) => ({ selector, action, reached: true, pass: true, detail: '' })) }
    },
  })
  it('passes a page only after a control was tried', async () => {
    const run = await runSwarm(port({ controls: [button] }), { source: page('<button id="go">Go</button><script>go.onclick = save</script>') })
    expect(run.verificationStatus).toBe('passed')
  })
  it('does not verify a scripted page that offered nothing to try', async () => {
    for (const code of ['<script>start()</script>', '<p onclick="start()">Text</p>']) {
      expect((await runSwarm(port({}), { source: page(code) })).verificationStatus).toBe('not-verified')
    }
    for (const plain of ['<p>Text</p>', '<script type="application/ld+json">{}</script>']) {
      expect((await runSwarm(port({}), { source: page(plain) })).verificationStatus).toBe('passed')
    }
    expect(hasEvidence({ ...empty, scripted: true }, [])).toBe(false)
    expect(verificationStatusFor([], true, false)).toBe('failed')
  })
  it.each([
    ['external-script', '<script src="app.js"></script>'],
    ['external-style', '<link rel="stylesheet" href="site.css">'],
    ['external-style', '<style>@import "site.css";</style>'],
    ['embedded-content', '<iframe src="map.html"></iframe>'],
    ['page-csp', '<meta http-equiv="Content-Security-Policy" content="script-src \'nonce-abc\' \'unsafe-inline\'">'],
    ['page-csp', '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'">'],
  ])('asks for confirmation when the preview left out %s', async (code, markup) => {
    const source = page('<button id="go">Go</button>' + markup)
    expect(sourceChecks(source).map((check) => check.code)).toEqual([code])
    const run = await runSwarm(port({ controls: [button] }), { source })
    expect(run.verificationStatus).toBe('needs-manual-confirmation')
    expect(run.manualChecks).toContainEqual(expect.objectContaining({ code }))
  })
  it('accepts a policy that allows inline code, data blocks and ordinary links', () => {
    expect(sourceChecks(page('<a href="https://example.invalid">Site</a><script type="application/json">{}</script><link rel="icon" href="i.png">'
      + '<meta http-equiv="content-security-policy" content="img-src \'self\'">'))).toEqual([])
  })
  it('keeps problems from a replay open', async () => {
    const problem: ManualCheck = { reason: 'uncertain', code: 'script-error', description: 'A page script failed in the preview: boom' }
    const base = port({ controls: [button] })
    const run = await runSwarm({ ...base, runTask: async (source, task) => ({ ...await base.runTask(source, task), manual: [problem] }) },
      { source: page('<button id="go">Go</button>') })
    expect(run.manualChecks).toContainEqual(problem)
    expect(run.verificationStatus).toBe('needs-manual-confirmation')
  })
})

describe('exploring stays bounded', () => {
  const text = (index: number) => ({ selector: '#p' + index, tag: 'p', type: '', role: '', label: 'P' + index, form: null, href: null, disabled: false,
    required: false, options: [], behaviorExcluded: false, scripted: true, delegate: 'html', ancestors: [] })
  const result = (task: Task): TaskResult => ({ taskId: task.id, pass: true, focusPath: [], hiddenFocus: [],
    steps: task.steps.map(({ selector, action }) => ({ selector, action, reached: true, pass: true, detail: '' })) })
  it('caps the candidates and says how many were left out', async () => {
    const observeClick = vi.fn(async (_: Source, selector: string) => ({ effects: selector === 'html' ? [] : ['dom:' + selector], controls: [] }))
    const found = await explore({ async inspect() { return { ...empty, controls: Array.from({ length: 60 }, (_, index) => text(index)) } },
      observeClick, async runTask(_, task) { return result(task) } }, page(''), undefined)
    expect(found.tasks).toHaveLength(40)
    expect(found.inspection.uncertain).toContainEqual(expect.objectContaining({ code: 'candidate-limit', description: expect.stringContaining('20 more elements') }))
  })
  it('drops elements whose click does the same as a click anywhere', async () => {
    const found = await explore({ async inspect() { return { ...empty, controls: [text(1), text(2)] } },
      async observeClick() { return { effects: ['attribute:#menu:hidden='], controls: [] } }, async runTask(_, task) { return result(task) } }, page(''), undefined)
    expect(found.tasks).toEqual([])
    expect(found.inspection.uncertain).toContainEqual(expect.objectContaining({ code: 'unsupported-event' }))
  })
})

describe('time budget and cancelling', () => {
  const issues = ['#one', '#two', '#three'].map((selector) => ({ kind: 'silent-error' as const, selector, evidence: '', wcag: [] }))
  const source = page('<p id="one">1</p><p id="two">2</p><p id="three">3</p>')
  const slow = (wait: number): PagePort => ({
    async inspect(candidate) {
      if (candidate.html !== source.html) await new Promise((resolve) => setTimeout(resolve, wait))
      return { ...empty, issues: issues.filter(({ selector }) => !new RegExp('id="' + selector.slice(1) + '"[^>]*aria-live').test(candidate.html)) }
    },
    async runTask() { throw new Error('No task expected.') },
  })
  it('lists the cards that no longer fitted', async () => {
    const run = await runSwarm(slow(120), { source, tasks: [], timeBudgetMs: 200 })
    expect(run.stopped).toEqual({ reason: 'time-budget', unprocessed: ['silent-error #two', 'silent-error #three'] })
    expect(run.html).toContain('id="one" aria-live')
    expect(run.html).not.toContain('id="two" aria-live')
    expect(run.verificationStatus).toBe('needs-manual-confirmation')
    expect(run.manualChecks).toContainEqual(expect.objectContaining({ code: 'time-budget' }))
    expect(run.events.at(-1)).toMatchObject({ type: 'run.finished', data: { stopped: run.stopped } })
  })
  it('returns the accepted repairs when it is cancelled', async () => {
    const controller = new AbortController()
    const run = await runSwarm(slow(20), { source, tasks: [], signal: controller.signal,
      onEvent: (event) => { if (event.type === 'reviewer.decided') controller.abort() } })
    expect(run.stopped).toEqual({ reason: 'aborted', unprocessed: ['silent-error #two', 'silent-error #three'] })
    expect(run.html).toContain('id="one" aria-live')
  })
  it('rejects when nothing was scanned before the cancel', async () => {
    await expect(runSwarm(slow(0), { source, tasks: [], signal: AbortSignal.abort() })).rejects.toThrow('cancelled')
  })
  it('replays the target before anything else and leaves the rest out after a miss', async () => {
    const step = (selector: string) => ({ selector, action: 'enter' as const, success: { kind: 'activated' as const, selector } })
    const tasks: Task[] = ['#first', '#broken', '#last'].map((selector) => ({ id: selector, goal: selector, steps: [step(selector)], success: step(selector).success }))
    const original = page('<button id="first">1</button><div id="broken">2</div><button id="last">3</button>')
    const replayed: string[] = []
    const run = await runSwarm({ async inspect() { return { ...empty } }, async runTask(candidate, task) {
      if (candidate.html !== original.html) replayed.push(task.id)
      const pass = task.id !== '#broken' || candidate.html.includes('control.click()')
      return { taskId: task.id, pass, focusPath: [], hiddenFocus: [], steps: [{ selector: task.id, action: 'enter', reached: true, pass, detail: '' }] }
    } }, { source: original, tasks })
    expect(replayed).toEqual(['#broken', '#broken', '#first', '#last'])
    expect(run.remaining).toEqual([])
  })
})

describe('single-pass baselines', () => {
  const source = page('<div id="a">Open</div>')
  const card = barrier('unreachable-control', '#a')
  it('lets the strong baseline pick the working rule and the weak one the first rule', () => {
    expect(proposeRule(source, card, 1, new Set())?.strategy).toBe('add-focus-semantics')
    expect(proposeBest(source, card)?.strategy).toBe('mirror-click-on-keyboard')
    expect(proposeBest(page('<div id="a">Open</div>', '<style>*:focus{outline:none}</style>'), card)?.strategy)
      .toBe('mirror-click-on-keyboard-with-visible-focus')
  })
})

describe('repairs change as little as possible', () => {
  it('extends one script and one style block instead of adding more', () => {
    const source = page('<div id="a">A</div><div id="b">B</div>')
    const first = proposeBest(source, barrier('unreachable-control', '#a'))!
    const second = proposeBest({ ...source, html: first.after }, barrier('unreachable-control', '#b'))!
    expect(second.after.match(/<script/g)).toHaveLength(1)
    expect(second.after).toContain('{"selector":"#a"},\n    {"selector":"#b"},')
  })
  it('gives headings, labels and list items no button role', () => {
    const wrapped = proposeBest(page('<h3 id="a">Fees</h3>'), barrier('unreachable-control', '#a'))!.after
    expect(wrapped).toMatch(/<h3 id="a"><button type="button"[^>]*>Fees<\/button><\/h3>/)
    expect(proposeBest(page('<li id="a">Row</li>'), barrier('unreachable-control', '#a'))!.after).toContain('<li id="a" tabindex="0">Row</li>')
  })
  it('puts the reorder hint after the list, also when the finding names a handle inside an item', () => {
    const list = '<ol id="list"><li draggable="true">One <button>Move</button></li><li draggable="true">Two <button id="a">Move</button></li></ol>'
    const after = proposeRule(page(list), barrier('drag-only-ordering', '#a'), 1, new Set())!.after
    expect(after).toMatch(/<\/ol><small id="key-hint-1"/)
    expect(after).toContain('"#list"')
  })
  it('corrects the text colour where it is written and only as far as needed', () => {
    const source = page('<p id="a" class="n">Pale</p>', '<style>/* p { color: red } */ .n { background: #fff; color: #999; margin: 0 } .n.on { color: #fff }</style>')
    const card = barrier('low-contrast', '#a', { contrast: { foreground: '#999999', background: '#ffffff', required: 4.5, rule: { sheet: 0, index: 0, selector: '.n' } } })
    const patch = proposeRule(source, card, 1, new Set())!
    const colour = /\.n \{ background: #fff; color: (#[0-9a-f]{6}); margin: 0 \} \.n\.on \{ color: #fff \}/.exec(patch.after)?.[1]
    expect(colour).toBeDefined()
    expect(contrastRatio(colour!, '#ffffff')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(colour!, '#ffffff')).toBeLessThan(4.8)
    expect(patch.after).not.toMatch(/!important|background-color/)
    const scoped = proposeRule(source, card, 2, new Set(['increase-contrast']))!
    expect(scoped.after).toContain('.n:where(#a) { color: ' + colour)
    expect(contrastRatio(readableColour('#335577', '#101820', 4.5)!, '#101820')).toBeGreaterThanOrEqual(4.5)
  })
  it.each(['例：A123456789', 'e.g. 0912', 'name@example.com', '3'])('leaves the sample placeholder "%s" to a person', (placeholder) => {
    expect(proposeRule(page('<input id="a" name="txtFld03" placeholder="' + placeholder + '">'), barrier('missing-label', '#a'), 1, new Set())).toBeUndefined()
  })
  it('names a field after the visible text beside it', () => {
    const source = page('<div>緊急聯絡人 <input id="a" name="txtFld03"></div>')
    const patch = proposeRule(source, barrier('missing-label', '#a', { nearbyText: { selector: 'html > body:nth-of-type(1) > main:nth-of-type(1) > div:nth-of-type(1)', text: '緊急聯絡人', bare: true } }), 1, new Set())!
    expect(patch.after).toContain('<span id="field-name-1">緊急聯絡人</span> <input id="a" name="txtFld03" aria-labelledby="field-name-1">')
  })
  it('shows the way out of a field in the language of the page', () => {
    const source = { mode: 'user' as const, html: '<html lang="zh-Hant"><body><label>備註<textarea id="a"></textarea></label></body></html>' }
    const patch = proposeRule(source, barrier('focus-trap', '#a', { trap: { selector: '#a', reason: 'cancelled' } }), 1, new Set())!
    expect(patch.after).toMatch(/<\/label><small id="key-hint-1"[^>]*>按 Esc 再按 Tab 即可離開此欄位。<\/small>/)
  })
  it('keeps a revealed sibling open while focus is inside it', () => {
    expect(focusSelector('.menu > li:hover > ul')).toBe('.menu > li:focus-within > ul')
    expect(focusSelector('.t:hover + .panel a')).toBe('.t:focus-within + .panel a, .t + .panel:focus-within a')
    expect(focusSelector('a:not(:hover) b')).toBe('')
  })
})

describe('model edits', () => {
  const source = '<main><p id="fee" style="color: #777">10 dollars</p><a id="more" href="#x">More</a></main>'
  it.each([
    ['style="color: #777"', 'style="background:url(https://outside.invalid/p)"'],
    ['style="color: #777"', 'style="background:u\\72l(//outside.invalid)"'],
    ['style="color: #777"', 'style="display: none"'],
    ['href="#x"', 'href="#x" ping="https://outside.invalid"'],
    ['id="fee"', 'id="fee" background="https://outside.invalid/p.png"'],
    ['id="fee"', 'id="fee" poster="https://outside.invalid/p.png"'],
    ['id="fee"', 'id="fee" srcset="https://outside.invalid/p.png 2x"'],
    ['id="fee"', 'id="fee" title="99 dollars"'],
    ['10 dollars', '99 dollars'],
  ])('refuses %s -> %s', (find, replace) => {
    expect(applyEdits(source, [{ find, replace }])).toBeUndefined()
  })
  it('still allows names and colours', () => {
    expect(applyEdits(source, [{ find: 'style="color: #777"', replace: 'style="color: #595959"' }])).toContain('#595959')
    expect(applyEdits(source, [{ find: 'id="more"', replace: 'id="more" aria-label="More about fees"' }])).toContain('More about fees')
  })
})

describe('small helpers', () => {
  it('compares results that contain a clock time or a random number', () => {
    expect(includesEffect(['dom:#r:In at 10:31:07'], 'dom:#r:In at 10:31:05')).toBe(true)
    expect(includesEffect(['dom:#r:Out'], 'dom:#r:In')).toBe(false)
    const stable = commonEffects(['dom:#r:Ticket 4821', 'attribute:#r:class=on'], ['dom:#r:Ticket 77', 'attribute:#r:class=on'])
    expect(stable).toEqual(['dom:#r:\u2026', 'attribute:#r:class=on'])
    expect(includesEffect(['dom:#r:Ticket 3', 'attribute:#r:class=on'], stable[0])).toBe(true)
  })
  it('escapes ids like the browser does', () => {
    expect(['送出', '1st', 'a.b', '-', 'a b'].map(idSelector)).toEqual(['#送出', '#\\31 st', '#a\\.b', '#\\-', '#a\\ b'])
  })
  it('cleans the content of templates and keeps them', () => {
    const { html, exclusions } = preparePage({ mode: 'user', html: '<template id="t"><img src="https://outside.invalid/x.png"><iframe src="//outside.invalid"></iframe><b>Row</b></template>' })
    expect(html).toContain('<template id="t"><img><b>Row</b></template>')
    expect(exclusions).toHaveLength(2)
  })
  it('reports extra key presses as a reminder only', () => {
    const run = (keys: number, pass = true, stops = 3): TaskResult => ({ taskId: 't', pass, focusPath: [], hiddenFocus: [], effort: { keys, stops },
      steps: [{ selector: '#a', action: 'enter', reached: true, pass, detail: '', keys }] })
    expect(effortNotes([run(4)], [run(5)])[0]).not.toHaveProperty('notice')
    expect(effortNotes([run(4)], [run(20)])[0]).toMatchObject({ comparable: true, notice: 'increased' })
    expect(effortNotes([run(4, false)], [run(20)])[0]).toMatchObject({ comparable: false })
    expect(effortNotes([run(4, false)], [run(20)])[0]).not.toHaveProperty('notice')
    expect(effortNotes([run(150, true, 140)], [run(150, true, 140)])[0]).toMatchObject({ notice: 'long-path' })
  })
})
