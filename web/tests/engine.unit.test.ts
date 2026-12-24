import { describe, expect, expectTypeOf, it, vi } from 'vitest'
import { parse } from 'parse5'
import { createProposalHandler } from '../api/propose'
import { eventSchema, sourceSchema } from '../src/engine/contracts'
import type { Barrier, Event, Inspection, PagePort, Task } from '../src/engine/contracts'
import { runSwarm } from '../src/engine/coordinator'
import { proposeRule, strategies } from '../src/engine/developer'
import { deriveTasks } from '../src/engine/explorer'
import { attr, elements, preparePage } from '../src/engine/page/html'
import type { ReviewInput } from '../src/engine/reviewer'

const html = '<main><h1>Example test</h1><div id="choose">Choose file</div><input id="file" type="file" hidden></main>'
const source = { mode: 'fixture', html } as const
const task: Task = {
  id: 'upload-test', goal: 'Choose a file',
  steps: [{ selector: '#choose', action: 'upload', value: 'sample.txt', success: { kind: 'file', selector: '#file', equals: 'sample.txt' } }],
  success: { kind: 'file', selector: '#file', equals: 'sample.txt' },
}
const empty: Inspection = { order: [], issues: [], controls: [], forms: [] }

function controlledPort(): PagePort {
  return {
    async inspect() { return structuredClone(empty) },
    async runTask(page) {
      const pass = page.html.includes('control.click()')
      return {
        taskId: task.id, pass, hiddenFocus: [], focusPath: [],
        steps: [{ selector: '#choose', action: 'upload', reached: true, pass, detail: pass ? 'Received.' : 'No file.' }],
      }
    },
  }
}

const uploadBarrier: Barrier = {
  id: 'upload', kind: 'click-only-upload', selector: '#choose', severity: 'blocks',
  wcag: ['2.1.1'], who: ['keyboard'], evidence: 'No file.', taskIds: ['upload-test'],
}

describe('engine contracts and coordination', () => {
  it('orders repairs and rejects the first unsuccessful patch independently', async () => {
    const events: Event[] = []
    const first = await runSwarm(controlledPort(), { source, tasks: [task], seed: 42, onEvent: (event) => events.push(event) })
    const next = await runSwarm(controlledPort(), { source, tasks: [task], seed: 42 })
    expect(first).toEqual(next)
    expect(events).toEqual(first.events)
    expect(events.every((event, index) => Object.isFrozen(event.data) && event.seq === index + 1 && eventSchema.safeParse(event).success)).toBe(true)
    expect(first.events.filter((event) => event.type === 'reviewer.decided').map((event) => event.data.pass)).toEqual([false, true])
    expect(first.diff).toContain('+++ after.html')
    expect(first.after[0].pass).toBe(true)
    expect(strategies.findIndex(({ id }) => id === 'add-focus-semantics')).toBeLessThan(
      strategies.findIndex(({ id }) => id === 'mirror-click-on-keyboard'),
    )
    expectTypeOf<ReviewInput>().not.toHaveProperty('strategy')
    expectTypeOf<ReviewInput['target']>().not.toHaveProperty('evidence')
  })

  it('leaves unrelated source alone and refuses oversized imports', () => {
    const patch = proposeRule(source, uploadBarrier, 1, new Set())
    expect(patch?.after).toContain('<div id="choose" tabindex="0" role="button">Choose file</div>')
    expect(patch?.after).toContain('<input id="file" type="file" hidden>')
    expect(sourceSchema.safeParse({ mode: 'user', html: '界'.repeat(350_000) }).success).toBe(false)
  })

  it('keeps inline code, removes remote markup and guards the preview copy', () => {
    const result = preparePage({
      mode: 'user',
      html: '<meta http-equiv=refresh content="0;url=https://outside.invalid"><a href="javascript:alert(1)" onclick="alert(1)">Open</a><script nonce="bad">for(;;){}</script><iframe srcdoc="bad"></iframe>',
    }, { nonce: 'test', parentOrigin: 'https://example.invalid', agent: 'void 0' })
    const nodes = elements(parse(result.html))
    expect(nodes.filter((node) => node.tagName === 'script').map((node) => attr(node, 'nonce'))).toEqual(['test', undefined])
    expect(result.html).toContain("form-action 'none'")
    expect(result.html).not.toMatch(/outside\.invalid|javascript:|<iframe/)
    expect(result.html).toContain('onclick=')
    expect(result.html).toContain('for(;;){globalThis.__accessswarmPreviewBudget();}')
    expect(result.html).toContain("script-src 'unsafe-inline'")
    expect(result.exclusions.length).toBeGreaterThanOrEqual(2)
  })

  it('derives keyboard activation and native submission as separate tasks', () => {
    const control = { role: '', type: 'text', tag: 'input', label: 'Name', selector: '#name', required: true, disabled: false,
      form: '#form', href: null, behaviorExcluded: false, options: [] }
    const tasks = deriveTasks({ ...empty, forms: ['#form'], controls: [
      control, { ...control, label: 'Send', selector: '#send', tag: 'button', type: 'submit', required: false },
    ] })
    expect(tasks.map((task) => task.steps.map((step) => step.action))).toEqual([['type'], ['type', 'enter']])
    expect(tasks[1].success).toEqual({ kind: 'submitted', selector: '#form' })
  })

  it('types an answer that the field accepts', () => {
    const field = (more: object) => deriveTasks({ ...empty, controls: [{ role: '', type: 'text', tag: 'input', label: 'Answer', selector: '#a', required: false, disabled: false,
      form: null, href: null, behaviorExcluded: false, options: [], textEntry: true, ...more }] })[0].steps[0].value
    for (const pattern of ['09\\d{8}', '[A-Z]{2}\\d{6}', '^\\d{3}-\\d{4}$', '[0-9]{5}', '\\w+@school\\.edu', 'A?[a-f]{1,3}']) {
      expect(new RegExp('^(?:' + pattern + ')$').test(field({ accepts: pattern })!), pattern).toBe(true)
    }
    // Too complex to guess, so the ordinary sample stays.
    expect(field({ accepts: '(?:yes|no) .+' })).toBe('Accessibility sample')
    expect(field({ type: 'email' })).toBe('review@example.invalid')
    expect(field({ label: 'Your e-mail' })).toBe('review@example.invalid')
    expect(field({ label: '手機' })).toBe('5550100')
    expect(field({ type: 'number', min: '2', max: '9', textEntry: undefined })).toBe('2')
    expect(field({ type: 'date', min: '2031-01-02', textEntry: undefined })).toBe('2031-01-02')
  })
})

const proposal = {
  barrier: { kind: 'missing-label', selector: '#email', evidence: 'Missing label.' },
  source: '<input id="email">', consent: true,
}
const makeRequest = (body: unknown, headers: HeadersInit = {}) => new Request('http://localhost/api/propose', {
  method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...headers },
})

describe('model proxy safety', () => {
  it('defaults off and rejects cross-origin, missing consent and oversized requests before any network call', async () => {
    const fake = vi.fn<typeof fetch>()
    const disabled = createProposalHandler({}, fake)
    expect((await disabled(makeRequest(proposal))).status).toBe(503)
    const enabled = createProposalHandler({ credential: 'fake', model: 'mock' }, fake)
    expect((await enabled(makeRequest(proposal, { Origin: 'https://outside.invalid' }))).status).toBe(403)
    expect((await enabled(makeRequest({ ...proposal, consent: false }))).status).toBe(400)
    expect((await enabled(makeRequest({ ...proposal, source: '界'.repeat(4097) }))).status).toBe(413)
    expect(fake).not.toHaveBeenCalled()
  })

  it('validates the fake provider response and caps requests', async () => {
    const fake = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ status: 'completed', output: [{ type: 'message', content: [
        { type: 'output_text', text: JSON.stringify({ edits: [{ find: 'id="email"', replace: 'aria-label="Email"' }] }) },
      ] }] }))
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: '{"after":false}' } }] }))
    const handler = createProposalHandler({ credential: 'fake', model: 'mock', limitPerMinute: 2 }, fake)
    expect(await (await handler(makeRequest(proposal))).json()).toEqual({ model: 'mock', edits: [{ find: 'id="email"', replace: 'aria-label="Email"' }] })
    expect((await handler(makeRequest(proposal))).status).toBe(502)
    expect((await handler(makeRequest(proposal))).status).toBe(429)
    expect(fake).toHaveBeenCalledTimes(2)
  })
})
