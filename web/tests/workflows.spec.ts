import { expect, test } from '@playwright/test'
import { checkTabOrder, openHarness, replayWithKeys, runEngine } from '../cli/browser'
import { workflows } from '../src/sites/workflows'

const url = 'http://127.0.0.1:5181/cli/harness.html'

test('Chinese type-ahead in a native select sends a trusted change and handles shared prefixes', async ({ page }) => {
  await openHarness(page, url)
  const site = workflows.find((site) => site.id === 'native-district')!
  const result = await replayWithKeys(page, { html: site.html, mode: 'fixture' }, site.tasks[0])
  expect(result.pass).toBe(true)
  await expect(page.frameLocator('#preview iframe').locator('#receipt')).toHaveText('2')
})

test('successive blockers get separate reviewed changes and retain the mouse workflow', async ({ page }) => {
  await openHarness(page, url)
  const site = workflows.find((site) => site.id === 'press-room')!
  const source = { html: site.html, mode: 'fixture' } as const
  const run = await runEngine(page, source, site.tasks, 'swarm')
  const discoveries = run.events.flatMap((event) => event.type === 'board.changed' && event.data.discovered
    ? [event.data.discovered.selector] : [])
  expect(discoveries).toEqual(['#folio', '#printOrder'])
  expect(run.events.filter((event) => event.type === 'reviewer.decided' && event.data.pass)).toHaveLength(3)
  expect(run.remaining).toEqual([])
  const repaired = { ...source, html: run.html }
  expect((await replayWithKeys(page, repaired, site.tasks[0])).pass).toBe(true)
  await page.evaluate((value) => window.accessSwarmHarness.mount(value), repaired)
  const frame = page.frameLocator('#preview iframe')
  for (const selector of ['#sizes', '#folio', '#printOrder']) await frame.locator(selector).click()
  await expect(frame.locator('#receipt')).toHaveText('Folio ordered')
})

test('a trapped editor keeps indentation and has a real keyboard exit', async ({ page }) => {
  await openHarness(page, url)
  const site = workflows.find((site) => site.id === 'invoice')!
  const source = { html: site.html, mode: 'fixture' } as const
  const before = await checkTabOrder(page, source)
  expect(before.actual.slice(0, 2)).toEqual(['#memo', '#memo'])
  const run = await runEngine(page, source, site.tasks, 'swarm')
  expect(run.before[0].steps[1].trap).toEqual({ reason: 'cancelled', selector: '#memo' })
  const repaired = { ...source, html: run.html }
  expect((await replayWithKeys(page, repaired, site.tasks[0])).pass).toBe(true)
  await page.evaluate((value) => window.accessSwarmHarness.mount(value), repaired)
  await page.locator('#start').focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  const frame = page.frameLocator('#preview iframe')
  await expect(frame.locator('#memo')).toHaveValue('  ')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Tab')
  await expect(frame.locator('#proof')).toBeFocused()
})

test('blur refocus is distinguished from an ordinary unreachable control', async ({ page }) => {
  await openHarness(page, url)
  const source = { mode: 'user', html: `<!doctype html><html lang="en"><head><title>Draft</title></head>
    <body><main><h1>Draft</h1><label>Title<input id="title" onblur="this.focus()"></label>
    <button id="save" onclick="receipt.value='Saved'">Save</button><output id="receipt"></output></main></body></html>` } as const
  const order = await checkTabOrder(page, source)
  expect(order.actual).toEqual(['#title', '#title'])
  const run = await runEngine(page, source, undefined, 'swarm')
  expect(run.before.some((task) => task.steps.some((step) => step.trap?.reason === 'refocused'))).toBe(true)
  const repaired = { ...source, html: run.html }
  expect((await checkTabOrder(page, repaired)).matches).toBe(true)
  expect((await replayWithKeys(page, repaired, run.tasks.at(-1)!)).pass).toBe(true)
})

test('a trusted-only Tab handler is discovered and reviewed with Playwright input', async ({ page }) => {
  await openHarness(page, url)
  const source = { mode: 'user', html: `<!doctype html><html lang="en"><head><title>Note</title></head>
    <body><main><h1>Note</h1><label>Note<textarea id="note" onkeydown="if(event.isTrusted && event.key==='Tab')event.preventDefault()"></textarea></label>
    <button id="post" onclick="sent.value='Posted'">Post</button><output id="sent"></output></main></body></html>` } as const
  const before = await checkTabOrder(page, source)
  expect(before.stall).toBe('#note')
  const run = await runEngine(page, source, undefined, 'swarm', undefined, before)
  expect(run.beforeInspection.issues).toContainEqual(expect.objectContaining({ selector: '#note', kind: 'focus-trap' }))
  expect(run.remaining).toEqual([])
  expect((await checkTabOrder(page, { ...source, html: run.html })).matches).toBe(true)
})
