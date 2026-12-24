import { describe, expect, it } from 'vitest'
import { runSwarm } from '../src/engine/coordinator'
import type { Inspection, Issue, PagePort, Source } from '../src/engine/contracts'
import { additionalAxeViolations } from '../src/engine/review-evidence'
import { review } from '../src/engine/reviewer'

const issue = (selector: string, rule = 'region'): Issue => ({
  kind: 'axe', selector, rule, wcag: [], evidence: rule,
})
const inspect = (issues: Issue[]): Inspection => ({ order: [], controls: [], forms: [], issues })
const source: Source = {
  mode: 'user',
  html: '<section id="panel"><span id="first">News</span><span id="second">Reports</span></section><p id="elsewhere">Updates</p>',
}

describe('independent regression comparison', () => {
  it('accepts the same rule moving down or up one branch', async () => {
    const original = inspect([issue('#panel')])
    const candidate = { ...source, html: source.html.replace('<span id="first">', '<span id="first" role="button">') }
    const port: PagePort = {
      async inspect(page) { return page === source ? original : inspect([issue('#second')]) },
      async runTask() { throw new Error('No tasks expected.') },
    }
    const result = await review(port, { patchId: 'patch', original: source, candidate, tasks: [],
      target: { kind: 'unreachable-control', selector: '#first', taskIds: [] } })
    expect(result.verdict.pass).toBe(true)
    expect(additionalAxeViolations([issue('#second')], [issue('#panel')], candidate.html, source.html)).toEqual([])
  })

  it('keeps a genuinely new rule, a different branch, and a newly inserted child', () => {
    const different = issue('#first', 'aria-required-attr')
    const sibling = issue('#elsewhere')
    const newChild = issue('#added')
    const candidate = source.html.replace('</section>', '<p id="added">New</p></section>')
    expect(additionalAxeViolations(
      [issue('#panel')], [issue('#second'), different, sibling, newChild], source.html, candidate,
    )).toEqual([different, sibling, newChild])
    expect(additionalAxeViolations([issue('#first')], [issue('#second')], source.html, source.html)).toEqual([issue('#second')])
    expect(additionalAxeViolations([issue('#panel')], [issue('#panel'), issue('#second')], source.html, source.html))
      .toEqual([issue('#second')])
  })

  it('allows a label repair with existing invisible focus but rejects new loss and an unfixed focus target', async () => {
    const ring = (selector: string): Issue => ({ kind: 'removed-focus-ring', selector, wcag: [], evidence: 'Missing outline.' })
    const oldRing = ring('#first')
    const newRing = ring('#second')
    const original = inspect([oldRing, { kind: 'missing-label', selector: '#first', wcag: [], evidence: 'Missing label.' }])
    const candidate = { ...source, html: source.html.replace('id="first"', 'id="first" aria-label="News"') }
    const check = (issues: Issue[], kind: 'missing-label' | 'removed-focus-ring') => review({
      async inspect() { return inspect(issues) },
      async runTask() { throw new Error('No tasks expected.') },
    }, { patchId: 'patch', original: source, candidate, tasks: [],
      target: { kind, selector: '#first', taskIds: [] } }, { inspection: original, results: [] })
    expect((await check([oldRing], 'missing-label')).verdict.pass).toBe(true)
    const regression = (await check([oldRing, newRing], 'missing-label')).verdict
    expect(regression.checks.find((item) => item.name === 'Visible focus')).toMatchObject({ pass: false })
    const unfixed = (await check([oldRing], 'removed-focus-ring')).verdict
    expect(unfixed.checks.find((item) => item.name === 'Target task or check')).toMatchObject({ pass: false })
  })
})

it('reconsiders a blocked proposal once after a later card repairs its prerequisite', async () => {
  const original: Source = {
    mode: 'user', html: '<input id="email" placeholder="Email"><p id="notice" style="color: #999">Notice</p>',
  }
  const port: PagePort = {
    async inspect(page) {
      const label = page.html.includes('aria-label="Email"')
      const contrast = !page.html.includes('color: #999')
      return inspect([
        ...(!label ? [{ kind: 'missing-label' as const, selector: '#email', evidence: 'No label.', wcag: [] }] : []),
        ...(!contrast ? [{ kind: 'low-contrast' as const, selector: '#notice', evidence: 'Low contrast.', wcag: [],
          contrast: { foreground: '#999999', background: '#ffffff', required: 4.5 } }] : []),
        ...(label && !contrast ? [issue('#notice', 'color-contrast')] : []),
      ])
    },
    async runTask() { throw new Error('No tasks expected.') },
  }
  const result = await runSwarm(port, { source: original, tasks: [] })
  expect(result.remaining).toEqual([])
  expect(result.events.filter((event) => event.type === 'developer.proposed').map((event) => event.data.id))
    .toEqual(['missing-label #email/1', 'low-contrast #notice/1', 'missing-label #email/4'])
  expect(result.events.filter((event) => event.type === 'board.changed'
    && event.data.reason?.includes('Reconsideration'))).toHaveLength(1)
})

describe('review of partial progress', () => {
  const task = {
    id: 'publish', goal: 'Publish a report',
    steps: ['#open', '#select', '#send'].map((selector) => ({
      selector, action: 'enter' as const, success: { kind: 'activated' as const, selector },
    })),
    success: { kind: 'text' as const, selector: '#receipt', includes: 'Sent' },
  }
  const run = (steps: boolean[], pass: boolean) => ({
    taskId: task.id, pass, focusPath: [], hiddenFocus: [],
    steps: task.steps.map(({ selector, action }, index) => ({
      selector, action, reached: true, pass: steps[index], detail: 'Test result',
    })),
  })
  async function evaluate(steps: boolean[], pass = false) {
    return (await review({
      async inspect() { return inspect([]) },
      async runTask() { return run(steps, pass) },
    }, { patchId: 'anonymous', original: source, candidate: source, tasks: [task],
      target: { selector: '#select', kind: 'failed-activation', taskIds: [task.id] } },
    { inspection: inspect([]), results: [run([true, false, false], false)] })).verdict
  }
  it('accepts a longer passing prefix even with another blocker', async () => {
    expect((await evaluate([true, true, false])).pass).toBe(true)
    expect((await evaluate([true, true, true], true)).pass).toBe(true)
  })
  it('rejects losing a working step or reaching the last step without completing the task', async () => {
    expect((await evaluate([false, true, true])).pass).toBe(false)
    expect((await evaluate([true, true, true])).pass).toBe(false)
    expect((await evaluate([true, false, true])).pass).toBe(false)
  })
})

it('bounds the repair queue and leaves excess issues visible', async () => {
  const issues = Array.from({ length: 70 }, (_, index) => issue('#note-' + index))
  const outcome = await runSwarm({
    async inspect() { return inspect(issues) },
    async runTask() { throw new Error('No tasks expected.') },
  }, { source, tasks: [] })
  expect(outcome.events.at(-1)).toMatchObject({ type: 'run.finished', data: { cardLimit: 64, omitted: 6 } })
  expect(outcome.remaining).toHaveLength(70)
  expect(outcome.verificationStatus).toBe('failed')
})
