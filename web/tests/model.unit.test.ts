import { expect, it, vi } from 'vitest'
import { createProposalHandler } from '../api/propose'
import { meteredModel } from '../cli/model'
import { applyEdits } from '../src/engine/model'
import { runSwarm } from '../src/engine/coordinator'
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
