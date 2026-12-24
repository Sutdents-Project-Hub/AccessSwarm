import type { FrameLocator } from '@playwright/test'
import type { Predicate } from '../../src/engine/contracts'
import { developmentSites } from '../../src/sites'
import { expect, tabTo, test } from './support'

const ownsFocus = () => document.activeElement?.tagName !== 'IFRAME'

/** Whether the page in this frame shows what its task was for. */
const shows = (frame: FrameLocator, success: Predicate) => frame.locator(success.selector).evaluate((element, wanted) => {
  const value = 'value' in element ? element.value : undefined
  if (wanted.kind === 'text') return !!element.textContent?.includes(wanted.includes)
  if (wanted.kind === 'value') return value === wanted.equals
  throw new Error('Teach this test the condition ' + wanted.kind + '.')
}, success)

const opened: Record<string, string> = { roster: '#calendar', gear: '#rentals' }

// Covers whatever pages the engine ships with. The quiet fixture also fails on any console message.
for (const site of developmentSites) test('the interface can show the whole run of ' + site.id, async ({ page }) => {
  await page.goto('/run/' + site.id)
  await page.getByRole('button', { name: 'Skip to the end' }).click()
  const finish = page.locator('.finish .button-large')
  await expect(finish).toBeVisible({ timeout: 25_000 })
  expect(await page.evaluate(ownsFocus)).toBe(true)
  const [{ success }] = site.tasks
  const finished = (await page.locator('.speech').textContent())!.includes('can be finished now')
  // The replayed page ends the way the task did, with the page's own answer to the last key.
  await expect.poll(() => shows(page.frameLocator('.run-stage iframe >> nth=-1'), success)).toBe(finished)
  // A page without barriers has nothing to compare and offers another page instead.
  if (await finish.evaluate((node) => node.localName === 'a')) await page.goto('/run/' + site.id + '/result')
  else await finish.click()
  await expect(page.locator('.compare .dot').first()).toBeAttached({ timeout: 15_000 })
  await expect(page.locator('.lead')).toContainText(finished ? 'The whole task works' : 'still cannot be finished')
  await expect.poll(() => shows(page.frameLocator('.compare-after iframe'), success)).toBe(finished)
  // What an earlier key opened stays open as well.
  if (opened[site.id]) await expect(page.frameLocator('.compare-after iframe').locator(opened[site.id])).toBeVisible()
  await expect(page.locator('.twice tbody tr')).toHaveCount(site.tasks[0].steps.length)
  // People read words here. A selector would mean that a control lost its name.
  await expect(page.locator('.twice')).not.toContainText('#')
  await expect(page.locator('.result-side')).not.toContainText('Tried another change.')
  expect(await page.evaluate(ownsFocus)).toBe(true)
})

test('a page that grabs focus cannot take it from the visitor', async ({ page, quiet }) => {
  await page.goto('/your-page')
  await page.getByText('Paste HTML instead').click()
  await page.getByLabel('HTML of your page').fill(`<!doctype html><html lang="en"><head><title>Pushy page</title></head><body><main><h1>News</h1>
    <button id="more" autofocus>More</button><p id="out" role="status"></p><dialog id="ad" aria-label="Offer"><button id="shut">Close</button></dialog>
    <script>shut.onclick = () => ad.close(); more.onclick = () => { out.textContent = 'More news.' }; more.focus(); ad.showModal()</script></main></body></html>`)
  await page.getByRole('button', { name: 'Check my page' }).click()
  const skip = page.getByRole('button', { name: 'Skip to the end' })
  await tabTo(page, skip)
  await expect(page.locator('.run-stage iframe').last()).toHaveCSS('opacity', '1')
  expect(await page.evaluate(ownsFocus)).toBe(true)
  await page.keyboard.press('Enter')
  await expect(page.locator('.finish .button-large')).toBeVisible({ timeout: 25_000 })
  await tabTo(page, page.locator('.finish .button-large'))
  await page.keyboard.press('Enter')
  await expect(page.locator('.compare .dot').first()).toBeAttached({ timeout: 15_000 })
  await page.waitForTimeout(500)
  expect(await page.evaluate(ownsFocus)).toBe(true)
  await tabTo(page, page.getByRole('button', { name: 'Try it yourself' }))
  // Chromium logs each attempt it refuses.
  quiet.splice(0, quiet.length, ...quiet.filter((entry) => !entry.includes('focus-without-user-activation')))
})
