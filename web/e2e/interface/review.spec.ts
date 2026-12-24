import { expect, test, wrap } from './support'
import type { Page } from '@playwright/test'

/* Each test repeats a problem that an outside review found in the interface. */
test.describe.configure({ timeout: 60_000 })

async function check(page: Page, html: string) {
  await page.goto('/your-page')
  await page.locator('input[type=file]').setInputFiles({ name: 'page.html', mimeType: 'text/html', buffer: Buffer.from(html) })
  await page.getByRole('button', { name: 'Check my page' }).click()
}
async function result(page: Page) {
  await page.getByRole('button', { name: 'Skip to the end' }).click()
  await expect(page.locator('.finish')).toBeVisible({ timeout: 40_000 })
  await page.locator('.finish .button-large').click()
}

const trap = wrap(`<label>留言<textarea onkeydown="if(event.key==='Tab')event.preventDefault()"></textarea></label><button onclick="this.textContent='收到'">送出</button>`)
for (const [name, open, next] of [
  ['a built-in page', (page: Page) => page.goto('/run/invoice/result'), '#proof'],
  ['an own page', async (page: Page) => { await check(page, trap); await result(page) }, 'button'],
] as const) test('Escape, then Tab, moves on inside ' + name + ', and Escape twice leaves it', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Try it yourself' }).click({ timeout: 40_000 })
  await expect(page.locator('.try iframe')).toHaveCSS('opacity', '1')
  const frame = page.frameLocator('.try iframe')
  const leave = page.locator('.try-keys > .button')
  await frame.locator('textarea').click()
  await expect(leave).toContainText('Esc twice leaves the page')
  await expect(page.locator('.try-keys [role=status]')).toHaveText('Esc, then Tab, goes to the next control.')
  await page.keyboard.press('Tab')
  await expect(frame.locator('textarea')).toBeFocused()
  await page.keyboard.press('Escape')
  // People press the second key when they are ready.
  await page.waitForTimeout(1200)
  await page.keyboard.press('Tab')
  await expect(frame.locator(next)).toBeFocused()
  await expect(leave).toContainText('Esc leaves the page')

  await frame.locator('textarea').click()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(1200)
  await expect(frame.locator('textarea')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(leave).toBeFocused()
})
