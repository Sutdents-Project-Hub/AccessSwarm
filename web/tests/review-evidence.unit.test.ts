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
    mode: 'user', html: '<input id="email" placeholder="Email"><p id="notice">Notice</p>',
  }
  const port: PagePort = {
    async inspect(page) {
      const label = page.html.includes('aria-label="Email"')
      const contrast = page.html.includes('background-color: #fff')
      return inspect([
        ...(!label ? [{ kind: 'missing-label' as const, selector: '#email', evidence: 'No label.', wcag: [] }] : []),
        ...(!contrast ? [{ kind: 'low-contrast' as const, selector: '#notice', evidence: 'Low contrast.', wcag: [] }] : []),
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
