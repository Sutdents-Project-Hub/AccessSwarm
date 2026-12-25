import { expect, it, vi } from 'vitest'
import { createProposalHandler } from '../api/propose'
import { meteredModel } from '../cli/model'
import { applyEdits, excerpt, wordsAdded } from '../src/engine/model'
import { runSwarm } from '../src/engine/coordinator'
import { maxProposalBytes } from '../src/engine/contracts'
import type { ModelProposal, Outcome, Task } from '../src/engine/contracts'
import { joinOutcomes } from '../src/ui/run/store'

const source = '<main><div id="offer" tabindex="0">Offer</div></main>'
const proposal: ModelProposal = {
  consent: true, source, barrier: { kind: 'failed-activation', selector: '#offer', evidence: 'No effect.' },
}
function request() {
  return new Request('https://app.invalid/api/propose', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(proposal),
  })
}

it.each([
  [200, { status: 'incomplete', output: [] }, 502, 'incomplete'],
  [200, { status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal', refusal: source }] }] }, 502, 'refusal'],
  [200, { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: source }] }] }, 502, 'invalid-edits'],
  [429, { detail: source }, 429, 'rate-limit'],
] as const)('sanitizes provider responses (%s, %s)', async (status, packet, expected, error) => {
  const handler = createProposalHandler({ credential: 'fake' }, async () => Response.json(packet, { status }))
  const response = await handler(request())
  expect(response.status).toBe(expected)
  expect(await response.json()).toEqual({ model: 'gpt-6.2-sol', error })
})

it('reports an empty answer as a decision not to change anything, with its cost', async () => {
  const handler = createProposalHandler({ credential: 'fake' }, async () => Response.json({
    status: 'completed', usage: { input_tokens: 9, output_tokens: 2 },
    output: [{ type: 'message', content: [{ type: 'output_text', text: '{"edits":[]}' }] }],
  }))
  const response = await handler(request())
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ model: 'gpt-6.2-sol', error: 'no-edit', usage: { inputTokens: 9, outputTokens: 2 } })
})

it('sends a short page whole and only the surroundings of the element from a long one', () => {
  const bytes = (text: string) => new TextEncoder().encode(text).length
  expect(excerpt(source, '#offer')).toBe(source)
  const filler = '<p>說明文字，長的頁面。</p>\n'.repeat(900)
  const long = '<main>' + filler + '<figure><img id="crest" src="crest.png"><figcaption>School crest</figcaption></figure>' + filler + '</main>'
  const part = excerpt(long, '#crest')!
  expect(bytes(part)).toBeLessThanOrEqual(maxProposalBytes)
  expect(part).toContain('<img id="crest" src="crest.png"><figcaption>School crest</figcaption>')
  expect(long).toContain(part)
  expect(part).toMatch(/^<[^]*>$/)
  // Controls that only a script draws are not in the source, so there is nothing to send.
  expect(excerpt(long, '#drawn-later')).toBeUndefined()
})

it('leaves the bytes of a photo out and keeps the tag around it editable', () => {
  const page = '<main><img id="team" src="data:image/png;base64,' + 'iVBORw0KGgo'.repeat(3000) + '"><p>Our team in May.</p></main>'
  const part = excerpt(page, '#team')!
  expect(part).toBe('<main><img id="team" src="data:..."><p>Our team in May.</p></main>')
  expect(applyEdits(page, [{ find: '<img id="team"', replace: '<img id="team" alt="Our team"' }])).toContain('alt="Our team" src="data:image/png;base64,iVBOR')
  // An edit that carries the shortened address back would lose the photo. It matches nothing.
  expect(applyEdits(page, [{ find: 'src="data:..."', replace: 'src="data:..." alt="Team"' }])).toBeUndefined()
})

it('names the words a model added, on the element that carries them', () => {
  const page = '<main><img id="a"><img id="b" alt="Old"><button id="c" aria-label="Close">x</button><p id="d">Send</p></main>'
  const added = (from: string, to: string) => wordsAdded(page, page.replace(from, to))
  expect(wordsAdded(page, page)).toEqual([])
  expect(added('<img id="a">', '<img id="a" alt="A red boat">')).toEqual([{ selector: '#a', words: 'A red boat' }])
  expect(added('<img id="a">', '<img id="a" alt="">')).toEqual([{ selector: '#a', words: '' }])
  expect(added('alt="Old"', 'alt="New"')).toEqual([{ selector: '#b', words: 'New' }])
  expect(added('<button', '<button tabindex="0"')).toEqual([])
  // Words that were already elsewhere on the page are still new here.
  expect(added('<img id="a">', '<img id="a" alt="Close">')).toEqual([{ selector: '#a', words: 'Close' }])
  expect(added('<img id="a">', '<img id="a" aria-labelledby="d">')).toEqual([{ selector: '#a', words: 'Send' }])
  expect(added('aria-label="Close"', 'aria-label="Close" aria-braillelabel="Go"')).toEqual([{ selector: '#c', words: 'Go' }])
  // A borrowed name is what the other element is called, also when that is a picture or a labelled button.
  expect(added('<img id="a">', '<img id="a" aria-labelledby="b c gone">')).toEqual([{ selector: '#a', words: 'Old Close #gone' }])
  // Page scripts copy a template into the page, so its words count too. It has no place of its own to point to.
  const later = '<main><template><img src="a.png"></template></main>'
  expect(wordsAdded(later, later.replace('<img', '<img alt="A cat"'))).toEqual([{ words: 'A cat' }])
  // Only a picture can be marked as decoration.
  expect(added('<p id="d">', '<p id="d" aria-label="">')).toEqual([])
})

it('refuses to hide an element or to take a name from it', () => {
  const page = '<main><img id="a" src="a.png"><button id="c" aria-label="Close">x</button><img id="b" alt="Old"></main>'
  const edit = (find: string, replace: string) => applyEdits(page, [{ find, replace }])
  expect(edit(' aria-label="Close"', '')).toBeUndefined()
  expect(edit('alt="Old"', 'alt=""')).toBeUndefined()
  expect(edit('<img id="a"', '<img id="a" aria-hidden="true"')).toBeUndefined()
  expect(edit('<img id="a"', '<img id="a" role="presentation"')).toBeUndefined()
  expect(edit('<img id="a"', '<img id="a" class="hide"')).toBeUndefined()
  expect(edit('<button id="c"', '<button id="c" tabindex="-1"')).toBeUndefined()
  expect(edit('<button id="c"', '<button id="c" alt=""')).toBeUndefined()
  expect(edit('<img id="a"', '<img id="a" alt="A boat"')).toContain('alt="A boat"')
  const change = (from: string, to: string) => applyEdits('<main><p>Go</p><div id="offer" ' + from + '>Offer</div></main>', [{ find: from, replace: to }])
  for (const to of ['data-x', 'tabindex=""', 'tabindex="-1"', 'tabindex="x"']) expect(change('tabindex="0"', to)).toBeUndefined()
  expect(change('tabindex="3"', 'tabindex="0"')).toContain('tabindex="0"')
  expect(change('role="button"', 'data-x')).toBeUndefined()
  expect(change('role="presentation"', 'role="button"')).toContain('role="button"')
  const later = '<main><template><b>Hi</b><button aria-label="Close">x</button></template></main>'
  expect(applyEdits(later, [{ find: ' aria-label="Close"', replace: '' }])).toBeUndefined()
  expect(applyEdits(later, [{ find: '<b>Hi</b>', replace: '<b>Bye</b>' }])).toBeUndefined()
})

const encoded = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFgAI/UZfZdgAAAABJRU5ErkJggg=='
it.each([
  ['src="data:image/png;base64,' + encoded + '"'], ['src="data:image/png;BASE64,' + encoded + '"'], ["src='data:image/png;charset=utf-8;base64," + encoded + "'"],
  ['src="data:image/png;base64,' + encoded.slice(0, 40) + '\n  ' + encoded.slice(40) + '"'], ['src=data:image/png;base64,' + encoded],
  ['style="background:url(data:image/jpeg;base64,' + encoded + ')"'], ['src="data:image/png,%89PNG' + encoded + '"'],
  ['src="data:image/png;name=pic(1).png;base64,' + encoded + '"'], ['src="data:image/png;base64&#44;' + encoded + '"'],
  ['src="data:;base64,' + encoded + '"'], ['src="data:,' + encoded + '"'], ['src="data&colon;image/png;base64,' + encoded + '"'],
  ['src="d&#97;ta:image/png;base64,' + encoded + '"'], ['srcset="data:image/png;base64,' + encoded + ' 1x, b.png 2x"'],
  ['src="a.png" src="data:image/png;base64,' + encoded + '"'], ['data-photo="{&quot;src&quot;:&quot;data:image/png;base64,' + encoded + '&quot;}"'],
  [`src="data:image/svg+xml,%3Csvg%3E%3Cimage href='data:image/png;base64,` + encoded + `'/%3E%3C/svg%3E"`],
])('never sends an encoded photo: %s', (attribute) => {
  const part = excerpt('<main><img id="photo" ' + attribute + '><p>Our team.</p></main>', '#photo')!
  expect(part).toContain('<img id="photo" ')
  expect(part).toContain('<p>Our team.</p>')
  for (let at = 0; at + 8 <= encoded.length; at += 8) expect(part).not.toContain(encoded.slice(at, at + 8))
})

it('keeps a drawing readable and leaves scripts, styles and comments out', () => {
  const drawing = `<img id="boat" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M1 2'/%3E%3C/svg%3E">`
  expect(excerpt(drawing, '#boat')).toBe(drawing)
  expect(excerpt('<img id="a"><script>const photo = "' + encoded.repeat(3) + '"</script>', '#a')).toBe('<img id="a"><script></script>')
  expect(excerpt('<style>b{color:red}</style><!-- Ask Ann --><b>1<p id="a" title="data:x,y">2</b>3</p><template><!-- Bo --><i>4</i></template>', '#a'))
    .toBe('<style></style><b>1<p id="a" title="data:...">2</b>3</p><template><i>4</i></template>')
})

it.each([
  ['<noscript><!-- Ask lee@example.org --><p>Turn on JavaScript.</p></noscript>', '<noscript><p>Turn on JavaScript.</p></noscript>'],
  ['<noscript><style>.x{background:url(lee@example.org)}</style><img src="data:image/png;base64,lee@example.org"></noscript>', '<noscript><style></style><img src="data:..."></noscript>'],
  [`<button onclick="openRecord('lee@example.org')">View</button>`, '<button onclick="...">View</button>'],
  ['<svg><g onload="x(\'lee@example.org\')"/><!-- lee@example.org --></svg>', '<svg><g onload="..."/></svg>'],
  ['<iframe><!-- lee@example.org --></iframe>', '<iframe></iframe>'],
  ['<template><button onclick="x(\'lee@example.org\')">Go</button></template>', '<template><button onclick="...">Go</button></template>'],
  ['<img src="data\n:image/png;base64,lee@example.org">', '<img src="data:...">'],
  ['<p>Bye</p><!-- lee@example.org', '<p>Bye</p>'],
])('leaves private notes and code out wherever they are: %s', (part, sent) => {
  expect(excerpt('<main><img id="photo" src="IMG_2031.jpg">' + part, '#photo')).toBe('<main><img id="photo" src="IMG_2031.jpg">' + sent)
})

it('cuts a long page only between whole tags', () => {
  const tail = 'a > b' + 'x'.repeat(13_000)
  expect(excerpt('<main><img id="photo" title="' + tail + '"></main>', '#photo')).toBe('<main><img id="photo" title="a > ..."></main>')
  const spaced = 'a > b' + ' x'.repeat(7_000)
  // The element itself does not fit, so nothing is sent.
  expect(excerpt('<main><img id="photo" title="' + spaced + '"></main>', '#photo')).toBeUndefined()
  expect(excerpt('<main><img id="photo"><p title="' + spaced + '"></p></main>', '#photo')).toBe('<main><img id="photo">')
})

it.each([['A red boat', 'Words from the model: A red boat'], ['', 'Words from the model: ']])(
  'never calls a page passed on words that only a model vouches for (%j)', async (alt, description) => {
    const html = '<main><h1>Boats</h1><img id="boat" src="boat.png"></main>'
    const port = {
      async inspect(page: { html: string }) {
        return { controls: [{ selector: '#boat', tag: 'img' }] as never[], order: [], forms: [],
          issues: page.html.includes('alt=') ? [] : [{ selector: '#boat', kind: 'missing-alt' as const, wcag: [], evidence: 'Images must have alternative text' }] }
      },
      async runTask() { throw new Error('No task expected.') },
    }
    const run = await runSwarm(port, { source: { mode: 'user', html }, tasks: [], model: { consent: true, async propose() {
      return { model: 'test', edits: [{ find: '<img id="boat"', replace: '<img id="boat" alt="' + alt + '"' }] }
    } } })
    expect(run.html).toContain('alt="' + alt + '"')
    expect(run.remaining).toEqual([])
    expect(run.manualChecks).toContainEqual({ reason: 'uncertain', code: 'model-words', selector: '#boat', description })
    expect(run.verificationStatus).toBe('needs-manual-confirmation')
  })

it('aborts a slow fake provider and never forwards the provider message', async () => {
  const handler = createProposalHandler({ credential: 'fake', timeoutMs: 5 }, async (_, init) =>
    new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error(source)))))
  expect((await handler(request())).status).toBe(504)
})

it('refuses ambiguous, overlapping, missing, whole-page or executable replacements', () => {
  expect(applyEdits(source, [{ find: 'div', replace: 'button' }])).toBeUndefined()
  expect(applyEdits(source, [{ find: 'id="offer"', replace: 'x' }, { find: 'offer', replace: 'y' }])).toBeUndefined()
  expect(applyEdits(source, [{ find: 'absent', replace: 'y' }])).toBeUndefined()
  expect(applyEdits(source, [{ find: source, replace: 'y' }])).toBeUndefined()
  expect(applyEdits(source, [{ find: 'Offer', replace: '<img onerror="evil()">' }])).toBeUndefined()
  expect(applyEdits(source, [{ find: 'tabindex="0"', replace: 'tabindex="0" aria-label="$&"' }])).toContain('aria-label="$&"')
})

it('reserves a conservative cost before concurrent requests and retains unknown usage', async () => {
  const handler = vi.fn(async () => Response.json({ error: 'timeout' }))
  const client = meteredModel('gpt-6.2-sol', 0.12, handler)
  await Promise.all([client.propose(proposal), client.propose(proposal)])
  expect(handler).toHaveBeenCalledTimes(1)
  expect(client.report()).toMatchObject({ missingUsage: 1, budgetSkips: 1 })
})

it('tries rules before the model, sends only observed review feedback, and stops at two calls', async () => {
  const step = { selector: '#offer', action: 'enter' as const, success: { kind: 'text' as const, selector: '#offer', includes: 'secret predicate' } }
  const task: Task = { id: 'offer', goal: 'secret goal', steps: [step], success: step.success }
  const calls: ModelProposal[] = []
  const run = await runSwarm({
    async inspect() { return { issues: [], controls: [], order: [], forms: [] } },
    async runTask() {
      return { taskId: 'offer', pass: false, focusPath: [], hiddenFocus: [],
        steps: [{ selector: '#offer', action: 'enter', reached: true, pass: false, detail: 'No change.' }] }
    },
  }, { source: { mode: 'user', html: source }, tasks: [task], model: { consent: true, async propose(request) {
    calls.push(request)
    return { model: 'test', edits: [{ find: 'tabindex="0"', replace: 'tabindex="0" aria-haspopup="true"' }] }
  } } })
  const authors = run.events.flatMap((event) => event.type === 'developer.proposed' ? [event.data.author] : [])
  expect(authors).toEqual(['rules', 'rules', 'model', 'model'])
  expect(calls).toHaveLength(2)
  expect(calls[1].feedback?.step).toEqual({ selector: '#offer', action: 'enter', detail: 'No change.' })
  expect(JSON.stringify(calls)).not.toContain('secret')
  expect(run.html).toBe(source)
})

it('caps a page at six model calls and handles unobserved provider failures without leaking content', async () => {
  const propose = vi.fn(async () => { throw new Error('sensitive upstream text') })
  const outcome = await runSwarm({
    async inspect() {
      return { controls: [], forms: [], order: [], issues: Array.from({ length: 7 }, (_, index) => ({
        selector: '#image' + index, kind: 'missing-alt' as const, wcag: [], evidence: 'No description',
      })) }
    },
    async runTask() { throw new Error('No task expected.') },
  }, { source: { mode: 'user', html: source }, tasks: [], model: { consent: true, propose } })
  expect(propose).toHaveBeenCalledTimes(6)
  expect(JSON.stringify(outcome.events)).not.toContain('sensitive upstream text')
  expect(outcome.remaining).toHaveLength(7)
  expect(outcome.events.some((event) => event.type === 'developer.skipped' && event.data.reason.includes('limit'))).toBe(true)
})

it('keeps unconfirmed words of a model when a person describes another picture', async () => {
  const inspection = { controls: [], order: [], forms: [], issues: [] }
  const outcome = (more: Partial<Outcome>) => ({ html: '<main></main>', events: [], before: [], after: [], remaining: [], manualChecks: [],
    beforeInspection: inspection, afterInspection: inspection, verificationStatus: 'passed', ...more }) as unknown as Outcome
  const check = { reason: 'uncertain' as const, code: 'model-words' as const, selector: '#one', description: 'Words from the model: Boat' }
  const joined = await joinOutcomes('<main></main>', outcome({ manualChecks: [check], verificationStatus: 'needs-manual-confirmation' }), outcome({}))
  expect(joined.manualChecks).toEqual([check])
  expect(joined.verificationStatus).toBe('needs-manual-confirmation')
  expect((await joinOutcomes('<main></main>', outcome({}), outcome({}))).verificationStatus).toBe('passed')
})
