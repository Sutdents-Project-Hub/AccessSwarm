import { bookingPage, expect, expectNoOverflow, manyControls, pictures, test, wrap } from './support'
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
async function describe(page: Page, words: string[]) {
  await expect(page.locator('.words')).toBeVisible()
  const more = page.locator('.words summary')
  if (await more.count()) await more.click()
  for (const [index, text] of words.entries()) await page.locator('.words input').nth(index).fill(text)
  await page.getByRole('button', { name: 'Save and check again' }).click()
}
const working = (page: Page) => page.locator('.engine-frames')
const heading = (page: Page) => page.getByRole('heading', { level: 1 })
/** Leaves this many characters free in the tab's storage. */
const fillStorage = (page: Page, room: number) => page.evaluate((free) => {
  let filler = ''
  for (let step = 4_000_000; step >= 1; step = Math.floor(step / 2)) {
    try {
      sessionStorage.setItem('filler', filler + 'x'.repeat(step))
      filler += 'x'.repeat(step)
    } catch { /* That much does not fit any more. */ }
  }
  sessionStorage.setItem('filler', filler.slice(free))
}, room)

test('words for a picture survive a reload on a page of almost 1 MB', async ({ page }) => {
  const html = wrap(image('photo') + buy)
  const comment = 'x'.repeat(990_000 - Buffer.byteLength(html) - 7)
  await check(page, html + '<!--' + comment + '-->')
  await result(page)
  await describe(page, ['分類照片'])
  await expect(page.locator('.group-fixed')).toContainText('You wrote: “分類照片”', { timeout: 40_000 })
  await expect(page.locator('.effort-note', { hasText: 'too large' })).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.group-fixed')).toContainText('You wrote: “分類照片”')
  await expect(working(page)).toHaveCount(0)
  await page.getByText('Code change').click()
  await expect(page.locator('.diff')).toContainText('alt="分類照片"')
})

test('a tab without any room says so before a reload loses the page', async ({ page }) => {
  await page.goto('/your-page')
  await fillStorage(page, 0)
  await check(page, bookingPage)
  await result(page)
  await expect(page.getByText('This tab has no room to keep your page. Download it before you reload.')).toBeVisible()
})

test('watching the run while the words are checked does not count as leaving', async ({ page }) => {
  await check(page, wrap(image('photo') + buy))
  await result(page)
  await describe(page, ['A teal square'])
  await page.getByRole('link', { name: 'Watch the run' }).click()
  await expect(page).toHaveURL('/run/your-page')
  await page.getByRole('button', { name: 'Skip to the end' }).click()
  await expect(page.locator('.tray-done')).toContainText('You wrote: “A teal square”', { timeout: 40_000 })
})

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

test('described pictures stay fixed when the visitor goes back, forward and reloads', async ({ page }) => {
  await check(page, pictures)
  await result(page)
  await describe(page, ['One', 'Two', 'Three', 'Four', 'Five'])
  await expect(page.locator('.group-words')).toHaveCount(0, { timeout: 40_000 })
  // Nothing on this page can be operated, so the words promise no keyboard test.
  await expect(heading(page)).toHaveText('You described 5 pictures.')
  await expect(page.locator('.lead')).toHaveText('5 barriers fixed. We scanned the page. It gave us nothing to operate, so no keyboard test ran.')

  await page.goBack()
  await expect(page).toHaveURL('/run/your-page')
  await expect(page.locator('.tray-done h2')).toHaveText('Fixed5')
  await expect(page.locator('.tray-done')).toContainText('You wrote: “Three”')
  await expect(page.locator('.tray-person h2')).toHaveText('Needs a person0')
  await page.getByText('Everything that happened').click()
  await expect(page.locator('.log')).toContainText('You described 5 pictures.')

  await page.goForward()
  await page.reload()
  await expect(heading(page)).toHaveText('You described 5 pictures.')
  await page.locator('.group-fixed summary').click()
  for (const words of ['One', 'Two', 'Three', 'Four', 'Five']) await expect(page.locator('.group-fixed')).toContainText('You wrote: “' + words + '”')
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
