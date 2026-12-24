import { expect, expectNoOverflow, manyControls, test, wrap } from './support'
import type { Page } from '@playwright/test'

/* Each test repeats a problem that an outside review found in the interface. */
test.describe.configure({ timeout: 60_000 })

const photo = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60'%3E%3Crect width='60' height='60' fill='teal'/%3E%3C/svg%3E"
const buy = `<div id="buy" onclick="document.getElementById('out').textContent='購買成功'">買票</div><p role="status" id="out"></p>`
const image = (id: string) => `<img id="${id}" src="${photo}">`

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
const heading = (page: Page) => page.getByRole('heading', { level: 1 })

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

test('a result asked for early says what was not tried, once each', async ({ page }) => {
  await check(page, manyControls)
  await page.getByRole('button', { name: 'Show the result now' }).click({ timeout: 30_000 })
  await expect(page.locator('.speech')).toHaveText('The check ended early. Not everything was tried.', { timeout: 15_000 })
  await expect(page.getByText('We could not tell')).toHaveCount(0)
  await page.getByRole('button', { name: 'See what is left' }).click()
  await expect(heading(page)).toHaveText('The check is not finished.')
  await expect(page.locator('.lead')).not.toContainText('no keyboard')
  const open = page.locator('.group-left')
  await expect(open).toHaveCount(1)
  const parts = await open.locator('.plain li').allTextContents()
  expect(parts.filter((part) => /^\d+ controls? not tried$/.test(part))).toHaveLength(1)
  for (const part of parts) expect(part).toMatch(/^\d+ (?:controls? not tried|actions? not repeated with the keyboard|barriers? not worked on)$/)
  expect(new Set(parts).size).toBe(parts.length)
  await expect(page.locator('.group-people')).toHaveCount(0)
  await open.getByRole('button', { name: 'Check again' }).click()
  await expect(page).toHaveURL('/run/your-page')
  await expect(page.getByRole('button', { name: 'Show the result now' })).toBeEnabled({ timeout: 20_000 })
})

const lines = (count: number) => '<p>分隔</p>'.repeat(count)
for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 720, height: 450 }]) {
  test('“Show it on the page” brings a far place into a window of ' + size.width + ' by ' + size.height, async ({ page }) => {
    await page.setViewportSize(size)
    await check(page, wrap(lines(120) + image('first') + lines(100) + image('second') + buy))
    await result(page)
    await expect(page.locator('.compare .dot').first()).toBeAttached({ timeout: 15_000 })
    const show = page.locator('.words').getByRole('button', { name: 'Show it on the page' })
    const place = page.locator('.compare-after iframe').contentFrame().locator('#second')
    for (const [index, target] of [[1, place], [0, page.locator('.compare-after iframe').contentFrame().locator('#first')], [1, place]] as const) {
      // The last time, the comparison has to open again first.
      if (index === 1) await page.getByRole('button', { name: 'Try it yourself' }).click()
      await show.nth(index).click()
      await expect(page.locator('.result-stage')).toBeFocused()
      // Inside the window, and not under a bar at its edge.
      await expect.poll(async () => {
        const box = await target.boundingBox()
        return !!box && box.y > size.height * 0.2 && box.y + box.height < size.height * 0.8
      }).toBe(true)
    }
    await expectNoOverflow(page)
  })
}
