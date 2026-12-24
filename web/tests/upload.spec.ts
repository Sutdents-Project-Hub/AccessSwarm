import { expect, test } from '@playwright/test'
import { checkTabOrder, openHarness, replayWithKeys, runEngine } from '../cli/browser'
import { scienceFair } from '../src/sites/science-fair'

const url = 'http://127.0.0.1:5181/cli/harness.html'

test('the science fair needs a second repair and receives project.pdf from real keys', async ({ page }) => {
  const diagnostics: string[] = []
  page.on('console', (message) => {
    if (/upload-probe|file chooser|user activation/i.test(message.text())) diagnostics.push(message.text())
  })
  await page.addInitScript(() => {
    const inspect = (event: KeyboardEvent | MouseEvent) => {
      const element = event.target
      if (!(element instanceof HTMLElement) || (element.id !== 'upload' && element.id !== 'project')) return
      if ('key' in event && event.key !== 'Enter') return
      console.debug('upload-probe ' + JSON.stringify({
        event: event.type, target: element.id, trusted: event.isTrusted,
        active: navigator.userActivation.isActive, hasFocus: document.hasFocus(),
        focused: document.activeElement?.id, visibility: document.visibilityState,
      }))
    }
    window.addEventListener('keydown', inspect, true)
    window.addEventListener('click', inspect, true)
  })
  await openHarness(page, url)
  const source = { mode: 'fixture', html: scienceFair.html } as const
  const [task] = scienceFair.tasks
  const original = await replayWithKeys(page, source, task)
  expect(original.pass).toBe(false)
  expect(original.steps.find((step) => step.selector === '#upload')?.reached).toBe(false)
  const outcome = await runEngine(page, source, scienceFair.tasks, 'swarm')
  const decisions = outcome.events.filter((event) => event.type === 'reviewer.decided')
  expect(decisions.map((event) => event.data.pass)).toEqual([false, true])
  expect(decisions[0].data.checks.find((check) => check.name === 'No new axe violations')?.pass).toBe(true)
  const first = outcome.events.find((event) => event.type === 'developer.proposed')
  if (first?.type !== 'developer.proposed') throw new Error('Missing first proposal.')
  const firstSource = { ...source, html: first.data.after }
  const firstScan = await page.evaluate((value) => window.accessSwarmHarness.inspect(value, false), firstSource)
  expect(firstScan.issues).toEqual([])
  const firstKeys = await replayWithKeys(page, firstSource, task)
  expect(firstKeys.steps.find((step) => step.selector === '#upload')).toMatchObject({ reached: true, pass: false })
  expect(firstKeys.pass).toBe(false)
  const repaired = { ...source, html: outcome.html }
  const after = await replayWithKeys(page, repaired, task)
  expect(after.steps, diagnostics.join('\n')).toEqual(expect.arrayContaining([expect.objectContaining({ selector: '#upload', reached: true, pass: true })]))
  expect(after.pass, JSON.stringify(after.steps)).toBe(true)
  const iframe = page.frameLocator('#preview iframe')
  await expect(iframe.locator('#filename')).toHaveText('project.pdf')
  await expect(iframe.locator('#confirmation')).toHaveText('Ocean Lab: project.pdf received.')
  expect((await checkTabOrder(page, repaired)).matches).toBe(true)
})

test('an imported inline upload div supports real keyboard file selection', async ({ page }) => {
  await openHarness(page, url)
  const source = { mode: 'user', html: `<!doctype html><html lang="en"><head><title>Photo</title></head><body><main><h1>Photo</h1>
    <div id="picker" onclick="document.getElementById('file').click()">Upload photo</div>
    <input type="file" hidden id="file" aria-label="Photo"></main></body></html>` } as const
  const outcome = await runEngine(page, source, undefined, 'swarm')
  expect(outcome.events.find((event) => event.type === 'explorer.completed')?.data.barriers)
    .toContainEqual(expect.objectContaining({ selector: '#picker', kind: 'click-only-upload' }))
  const [task] = outcome.tasks
  expect((await replayWithKeys(page, { ...source, html: outcome.html }, task)).pass).toBe(true)
  const file = page.frameLocator('#preview iframe').locator('#file')
  expect(await file.evaluate((input) => (input as HTMLInputElement).files?.[0]?.name)).toBe('sample.txt')
})
