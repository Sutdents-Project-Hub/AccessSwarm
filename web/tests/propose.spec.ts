import { expect, test } from '@playwright/test'
import { createProposalHandler } from '../api/propose'
import { meteredModel } from '../cli/model'
import { openHarness, runEngine } from '../cli/browser'

test('fake Responses loop rejects one edit, reports usage and accepts the independent retry', async ({ page }) => {
  const inputs: string[] = []
  const handler = createProposalHandler({ credential: 'fake' }, async (url, init) => {
    expect(url).toBe('https://api.openai.com/v1/responses')
    const request = JSON.parse(String(init?.body))
    expect(request).toMatchObject({
      model: 'gpt-6.2-sol', store: false, reasoning: { effort: 'low' },
      text: { format: { type: 'json_schema', strict: true, schema: { additionalProperties: false, required: ['edits'] } } },
    })
    expect(request).not.toHaveProperty('temperature')
    expect(request).not.toHaveProperty('top_p')
    inputs.push(request.input)
    const edits = [{ find: 'id="alias"', replace: inputs.length === 1 ? 'id="alias" class="large"' : 'id="alias" aria-label="Alias"' }]
    return Response.json({
      status: 'completed', usage: { input_tokens: 100, output_tokens: 30 },
      output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ edits }) }] }],
    })
  })
  const client = meteredModel('gpt-6.2-sol', 1, handler)
  await openHarness(page, 'http://127.0.0.1:5181/cli/harness.html')
  const html = '<!doctype html><html lang="en"><head><title>Alias</title></head><body><main><h1>Alias</h1><input id="alias"></main></body></html>'
  const run = await runEngine(page, { mode: 'fixture', html }, [], 'swarm', client)
  const decisions = run.events.flatMap((event) => event.type === 'reviewer.decided' ? [event.data] : [])
  expect(decisions.map((decision) => decision.pass)).toEqual([false, true])
  expect(JSON.parse(inputs[1]).feedback.reason).toBe(decisions[0].reason)
  expect(JSON.parse(inputs[0])).not.toHaveProperty('seeded')
  expect(run.events.flatMap((event) => event.type === 'developer.proposed' ? [event.data.model?.call] : [])).toEqual([1, 2])
  expect(client.report()).toMatchObject({ calls: 2, estimatedUsd: 0.001, usage: { inputTokens: 200, outputTokens: 60 } })
  expect(run.html).toContain('aria-label="Alias"')
  expect(run.remaining).toEqual([])
})

test('Vite exposes the same endpoint without sending unconsented source', async ({ request }) => {
  const response = await request.post('/api/propose', { data: { consent: false } })
  expect([400, 503]).toContain(response.status())
  expect(response.headers()['cache-control']).toBe('no-store')
})
