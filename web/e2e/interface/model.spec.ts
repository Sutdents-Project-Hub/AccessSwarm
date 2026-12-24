import { expect, test } from './support'
import type { Page } from '@playwright/test'

/*
 * GPT is never called here. The server half is replaced, so these tests only cover what a visitor
 * sees and what the browser would send. A run against the real model has not been verified.
 */
// Only a real pointer click works, so every built-in repair fails.
const stubborn = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Stubborn page</title></head><body><main><h1>Stubborn page</h1>
<div id="gate" style="width:200px;padding:12px;border:1px solid #333">Open the gate</div><p id="out" role="status"></p>
<script>document.getElementById('gate').addEventListener('click', (event) => { if (event.detail) document.getElementById('out').textContent = 'Open.' })</script></main></body></html>`

async function enable(page: Page) {
  const sent: string[] = []
  await page.route('**/api/model', (route) => route.fulfill({ json: { enabled: true, model: 'gpt-test' } }))
  await page.route('**/api/propose', (route) => {
    sent.push(route.request().postData() ?? '')
    // An answer the engine cannot use. The run has to stay honest about it.
    return route.fulfill({ json: { error: 'refusal' } })
  })
  return sent
}
async function open(page: Page) {
  await page.goto('/your-page')
  await page.getByText('Paste HTML instead').click()
  await page.getByLabel('HTML of your page').fill(stubborn)
}
const run = async (page: Page) => {
  await page.getByRole('button', { name: 'Check my page' }).click()
  await page.getByRole('button', { name: 'Skip to the end' }).click()
  await expect(page.locator('.finish')).toBeVisible({ timeout: 25_000 })
}

test('without a key nothing on the screens mentions GPT as available', async ({ page }) => {
  await open(page)
  await expect(page.getByRole('checkbox')).toHaveCount(0)
  await run(page)
  await expect(page.getByText(/GPT|OpenAI/)).toHaveCount(0)
  await expect(page.locator('.author-model')).toHaveCount(0)
})

test('the page is sent only after the visitor agrees', async ({ page }) => {
  const sent = await enable(page)
  await open(page)
  const consent = page.getByRole('checkbox', { name: /Ask GPT when our own repairs fail/ })
  await expect(consent).not.toBeChecked()
  await run(page)
  expect(sent).toEqual([])

  // The finished run offers it once more, again with its own consent.
  const ask = page.getByRole('button', { name: 'Run again with GPT' })
  await expect(ask).toBeDisabled()
  await page.getByRole('checkbox', { name: /I agree to send/ }).check()
  await ask.click()
  await page.getByRole('button', { name: 'Skip to the end' }).click()
  await expect(page.locator('.finish')).toBeVisible({ timeout: 25_000 })
  await expect.poll(() => sent.length).toBeGreaterThan(0)
  expect(sent[0]).toContain('"consent":true')
  // The failed answer leaves the barrier with a person and nobody takes credit for GPT.
  await expect(page.locator('.tray-person li')).toHaveCount(1)
  await expect(page.locator('.author-model')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Approve the fix' })).toHaveCount(0)
})
