import { expect, setLanguage, test } from './support'
import type { Page } from '@playwright/test'

/*
 * GPT is never called here. The server half is replaced, so these tests only cover what a visitor
 * sees and what the browser would send. `pnpm model:check` asks the real model.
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
async function open(page: Page, html = stubborn) {
  await page.goto('/your-page')
  await page.getByText('Paste HTML instead').click()
  await page.getByLabel('HTML of your page').fill(html)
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

const drawn = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Boats</title></head><body><main><h1>Boats</h1>
<img id="boat" width="200" height="100" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 10'%3E%3Cpath d='M4 6H16L13 9H6Z' fill='%23c2410c'/%3E%3C/svg%3E"></main></body></html>`

for (const [language, words] of [
  ['en', { title: 'Words GPT wrote', quote: '“A red boat”', decline: 'GPT had no safe change to suggest' }],
  ['zh-Hant', { title: 'GPT 寫的文字', quote: '「A red boat」', decline: 'GPT 也沒有安全的改法' }],
] as const) {
  const start = async (page: Page, answer: object) => {
    await setLanguage(page, language)
    await page.route('**/api/model', (route) => route.fulfill({ json: { enabled: true, model: 'gpt-test' } }))
    await page.route('**/api/propose', (route) => route.fulfill({ json: { model: 'gpt-test', ...answer } }))
    await page.goto('/your-page')
    await page.getByText(/Paste HTML instead|改用貼上 HTML/).click()
    await page.locator('textarea').fill(drawn)
    await page.getByRole('checkbox').check()
    await page.getByRole('button', { name: /Check my page|檢查我的網頁/ }).click()
    await page.getByRole('button', { name: /Skip to the end|直接看結果/ }).click()
    await expect(page.locator('.finish')).toBeVisible({ timeout: 25_000 })
  }
  test('words that GPT wrote are used but wait for a person in ' + language, async ({ page }) => {
    await start(page, { edits: [{ find: '<img id="boat"', replace: '<img id="boat" alt="A red boat"' }] })
    await page.getByRole('button', { name: /See what is left|看看還剩什麼/ }).click()
    const item = page.locator('.item').filter({ hasText: words.title })
    await expect(item).toContainText(words.quote)
    await expect(page.getByRole('button', { name: /Approve the fix|同意這個修復/ })).toHaveCount(0)
  })
  test('a declined question leaves the picture to a person in ' + language, async ({ page }) => {
    await start(page, { error: 'no-edit' })
    await page.getByRole('button', { name: /See what is left|看看還剩什麼/ }).click()
    await expect(page.locator('.effort-note').filter({ hasText: words.decline })).toHaveCount(1)
    await expect(page.locator('.author-model')).toHaveCount(0)
  })
}
