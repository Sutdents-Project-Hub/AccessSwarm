import { once } from 'node:events'
import { createServer } from 'node:http'
import { expect, test } from '@playwright/test'
import { z } from 'zod'
import { createProposalHandler } from '../api/propose'

test('optional proposals contact only the configured fake HTTP provider', async () => {
  const payloads: unknown[] = []
  const server = createServer(async (request, response) => {
    if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
      response.writeHead(404).end()
      return
    }
    let body = ''
    for await (const chunk of request) body += chunk.toString()
    payloads.push(JSON.parse(body))
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ after: '<button aria-label="Reserve"></button>' }) } }],
    }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Fake provider did not start.')
    const propose = createProposalHandler({
      credential: 'fake-http-only', model: 'test-provider', baseUrl: 'http://127.0.0.1:' + address.port + '/v1',
    })
    const response = await propose(new Request('http://127.0.0.1/api/propose', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        consent: true, source: '<button></button>',
        barrier: { kind: 'missing-label', selector: 'button', evidence: 'The button has no accessible name.' },
      }),
    }))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ after: '<button aria-label="Reserve"></button>' })
    expect(payloads).toHaveLength(1)
    const parsed = z.object({ model: z.literal('test-provider'), messages: z.array(z.object({ role: z.string(), content: z.string() })) }).parse(payloads[0])
    expect(parsed.messages.find((message) => message.role === 'user')?.content).toContain('<button></button>')
  } finally {
    server.close()
    await once(server, 'close')
  }
})
