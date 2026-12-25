import { expect, it, vi } from 'vitest'
import { createProposalHandler } from '../api/propose'
import { meteredModel } from '../cli/model'
import { applyEdits, excerpt, wordsAdded } from '../src/engine/model'
import { runSwarm } from '../src/engine/coordinator'
import { maxProposalBytes } from '../src/engine/contracts'
import type { ModelProposal, Task } from '../src/engine/contracts'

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
  expect(part).toBe('<main><img id="team" src="data:image/png;base64,..."><p>Our team in May.</p></main>')
  expect(applyEdits(page, [{ find: '<img id="team"', replace: '<img id="team" alt="Our team"' }])).toContain('alt="Our team" src="data:image/png;base64,iVBOR')
  // An edit that carries the shortened address back would lose the photo. It matches nothing.
  expect(applyEdits(page, [{ find: 'src="data:image/png;base64,..."', replace: 'src="data:image/png;base64,..." alt="Team"' }])).toBeUndefined()
})

it('names the words a model added for assistive technology', () => {
  const page = '<main><img id="a"><img id="b" alt="Old"><button aria-label="Close">x</button></main>'
  expect(wordsAdded(page, page)).toEqual([])
  expect(wordsAdded(page, page.replace('<img id="a">', '<img id="a" alt="A red boat">'))).toEqual(['A red boat'])
  expect(wordsAdded(page, page.replace('<img id="a">', '<img id="a" alt="">'))).toEqual([''])
  expect(wordsAdded(page, page.replace('alt="Old"', 'alt="New"'))).toEqual(['New'])
  expect(wordsAdded(page, page.replace('<button', '<button tabindex="0"'))).toEqual([])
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
