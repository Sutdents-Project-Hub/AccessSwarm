import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { bookingPage, expect, expectNoOverflow, longPage, test, wrap } from './support'
import type { Page } from '@playwright/test'

async function check(page: Page, html: string) {
  await page.goto('/your-page')
  await page.getByText('Paste HTML instead').click()
  await page.getByLabel('HTML of your page').fill(html)
  await page.getByRole('button', { name: 'Check my page' }).click()
}
const finish = async (page: Page) => {
  await page.getByRole('button', { name: 'Skip to the end' }).click()
  await expect(page.locator('.finish')).toBeVisible({ timeout: 25_000 })
}

const picture = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='60'%3E%3Crect width='80' height='60' fill='teal'/%3E%3C/svg%3E"

test('every input problem says what to do and keeps the text', async ({ page }) => {
  await page.goto('/your-page')
  await page.getByRole('button', { name: 'Check my page' }).click()
  await expect(page.getByRole('alert')).toHaveText('Add a page first.')
  await page.getByText('Paste HTML instead').click()
  const box = page.getByLabel('HTML of your page')
  await box.fill('only words')
  await page.getByRole('button', { name: 'Check my page' }).click()
  await expect(page.getByRole('alert')).toContainText('does not look like HTML')
  await expect(box).toHaveValue('only words')
  const files = page.locator('input[type=file]').first()
  await files.setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('x') })
  await expect(page.getByRole('alert')).toContainText('Choose an .html file')
  await files.setInputFiles({ name: 'big.html', mimeType: 'text/html', buffer: Buffer.alloc(1024 * 1024 + 1, 'a') })
  await expect(page.getByRole('alert')).toContainText('over 1 MB')
  await files.setInputFiles({ name: 'boats.html', mimeType: 'text/html', buffer: Buffer.from(bookingPage) })
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByText('boats.html')).toBeVisible()
  await page.getByRole('button', { name: 'Check my page' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('boats.html')
  await finish(page)
  await page.getByRole('button', { name: 'Approve the fix' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download page' }).click()
  expect((await download).suggestedFilename()).toBe('boats-repaired.html')
})

const bakeSale = fileURLToPath(new URL('./bake-sale', import.meta.url))

test('a whole folder is checked together, and the repaired page fits back into it', async ({ page, context }, info) => {
  // Two full checks, before and after the picture is described.
  test.setTimeout(60_000)
  await page.goto('/your-page')
  await page.getByLabel('Choose folder').setInputFiles(bakeSale)
  await expect(page.locator('.drop-file')).toContainText('index.html')
  await expect(page.locator('.own-files')).toContainText('Checked together with style.css, app.js, cake.png.')
  await page.getByRole('button', { name: 'Check my page' }).click()
  await finish(page)
  await page.getByRole('button', { name: 'See what is left' }).click()
  // The picture is there to be described, although the page only names its file.
  await expect(page.locator('.group-words img')).toHaveAttribute('src', /^data:image\/png/)
  await page.getByLabel('What does this picture show?').fill('A lemon cake')
  await page.getByRole('button', { name: 'Save and check again' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Everything we found works by keyboard.', { timeout: 25_000 })
  await expect(page.getByText('Put it back in its folder.')).toBeVisible()
  await page.getByText('Code change').click()
  await expect(page.locator('.diff')).toContainText('<img src="pics/cake.png" width="96" height="72" alt="A lemon cake">')
  await expect(page.locator('.diff')).not.toContainText('accessswarm-file')
  // After a reload the files are gone, but the page still knows which parts were theirs.
  await page.reload()
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download page' }).click()
  const download = await waiting
  expect(download.suggestedFilename()).toBe('index-repaired.html')
  const html = readFileSync(await download.path(), 'utf8')
  expect(html).toContain('<link rel="stylesheet" href="css/style.css">')
  expect(html).toContain('<script defer src="js/app.js"></script>')
  expect(html).not.toMatch(/data:|data-accessswarm/)
  // Back in its folder, the page works with its own files and without a mouse.
  const folder = info.outputPath('site')
  cpSync(bakeSale, folder, { recursive: true })
  writeFileSync(folder + '/index.html', html)
  const site = await context.newPage()
  await site.goto('file://' + folder + '/index.html')
  await expect(site.locator('header')).toHaveCSS('background-color', 'rgb(138, 59, 18)')
  for (const key of ['Tab', 'Enter', 'Tab', 'Tab', 'Enter']) await site.keyboard.press(key)
  await expect(site.locator('#order')).toHaveText('Carrot cake is yours.')
})

test('a folder can be dropped, and a site with several pages lets the visitor pick one', async ({ page, context }, info) => {
  const folder = info.outputPath('stall')
  cpSync(bakeSale, folder, { recursive: true })
  writeFileSync(folder + '/about.html', '<!doctype html><html lang="en"><title>About</title><main><h1>About us</h1></main></html>')
  await page.goto('/your-page')
  const box = (await page.locator('.drop').boundingBox())!
  const browser = await context.newCDPSession(page)
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await browser.send('Input.dispatchDragEvent', {
    type, x: box.x + 40, y: box.y + 40, data: { items: [], files: [folder], dragOperationsMask: 1 },
  })
  await expect(page.locator('.drop-file')).toContainText('index.html')
  await expect(page.locator('.own-files')).toContainText('Checked together with style.css, app.js, cake.png.')
  await page.getByLabel('Page to check').selectOption('stall/about.html')
  await expect(page.locator('.drop-file')).toContainText('about.html')
  await expect(page.getByText('Checked together')).toHaveCount(0)
})

test('a page on its own says which files it still needs and takes them later', async ({ page }) => {
  await page.goto('/your-page')
  await page.getByLabel('Choose files').setInputFiles(bakeSale + '/index.html')
  await expect(page.locator('.own-missing')).toContainText('The page also asks for style.css, app.js, cake.png.')
  await page.getByLabel('Add files').setInputFiles([bakeSale + '/css/style.css', bakeSale + '/js/app.js'])
  await expect(page.locator('.own-files')).toContainText('Checked together with style.css, app.js.')
  await expect(page.locator('.own-missing')).toContainText('The page also asks for cake.png.')
  await page.getByRole('button', { name: 'Remove' }).click()
  await expect(page.locator('.own-files')).toHaveCount(0)
})

test('a running check can be stopped with the button and with Escape', async ({ page }) => {
  await check(page, bookingPage)
  await page.getByRole('button', { name: /Stop the check/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('You stopped the check.')
  await page.getByRole('button', { name: 'Check again' }).click()
  await expect(page.locator('.speech')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('You stopped the check.')
})

test('unclear controls stay open for a person, with a way to see them', async ({ page }) => {
  await check(page, unclear)
  await finish(page)
  await expect(page.getByRole('button', { name: 'Approve the fix' })).toHaveCount(0)
  await page.getByRole('button', { name: 'See what is left' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('1 thing left for a person to check.')
  await expect(page.getByText('You approved this fix.')).toHaveCount(0)
  const item = page.locator('.group-people li')
  await expect(item).toContainText('Mystery')
  await item.getByRole('button', { name: 'Show it on the page' }).click()
  await expect(page.locator('.result-stage')).toBeFocused()
  await expect(page.locator('.mark-tag-ask')).toHaveText('Needs a person')
  // Nothing was changed, so there is no before and after to compare.
  await expect(page.getByText('No code was changed.')).toBeVisible()
  await expect(page.getByRole('slider')).toHaveCount(0)
})

test('a page with nothing to try is never called a success', async ({ page }) => {
  await check(page, wrap('<p id="note">Hello</p>', "document.getElementById('note').textContent = 'Good evening'"))
  await finish(page)
  await expect(page.locator('.speech')).toHaveText('Nothing here reacted, so nothing could be checked.')
  await page.getByRole('button', { name: 'See what is left' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('We found nothing to try.')
  await expect(page.locator('.lead')).toContainText('That is not a pass.')
})

test('parts that could not be loaded are named in the visitor’s language', async ({ page }) => {
  await check(page, wrap('<button id="go">Order</button><p id="note" role="status"></p><script src="https://example.invalid/a.js"></script>',
    "document.getElementById('go').addEventListener('click', () => { document.getElementById('note').textContent = 'Ordered' })"))
  await finish(page)
  await page.getByRole('button', { name: 'See what is left' }).click()
  await expect(page.locator('.group-people li')).toContainText('A script from another file')
  await page.getByRole('button', { name: /Switch to Traditional Chinese/ }).click()
  await expect(page.locator('.group-people li')).toContainText('放在別處的程式')
})

test('a picture waits for the visitor’s own words and is checked again', async ({ page }) => {
  await check(page, pictured)
  await finish(page)
  await page.getByRole('button', { name: 'See what is left' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('One picture is waiting for your words.')
  await page.getByRole('button', { name: 'Save and check again' }).click()
  await expect(page.getByRole('alert')).toHaveText('Write a few words first.')
  await page.getByLabel('What does this picture show?').fill('A teal boat')
  await page.getByRole('button', { name: 'Save and check again' }).click()
  await expect(page.locator('.group-words')).toHaveCount(0, { timeout: 25_000 })
  await expect(page.getByRole('heading', { level: 1 })).not.toContainText('waiting')
  await page.getByText('Code change').click()
  await expect(page.locator('.diff')).toContainText('alt="A teal boat"')
  // The words are the visitor's. No agent takes the credit.
  await expect(page.locator('.group-fixed')).toContainText('You wrote: “A teal boat”')
})

test('a picture that the page draws itself takes the visitor’s words too', async ({ page }) => {
  await check(page, wrap('<div id="root"></div>', `document.getElementById('root').innerHTML = '<img src="${picture.replaceAll("'", "\\'")}">'`))
  await finish(page)
  await page.getByRole('button', { name: 'See what is left' }).click()
  await page.getByLabel('What does this picture show?').fill('A teal boat')
  await page.getByRole('button', { name: 'Save and check again' }).click()
  await expect(page.locator('.group-words')).toHaveCount(0, { timeout: 25_000 })
  await expect(page.locator('.group-fixed')).toContainText('You wrote: “A teal boat”')
})

test('several pictures are described in one go and checked once', async ({ page }) => {
  await check(page, gallery)
  await finish(page)
  await page.getByRole('button', { name: 'See what is left' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('5 pictures are waiting for your words.')
  const fields = page.getByLabel('What does this picture show?')
  await expect(fields.nth(2)).toBeVisible()
  await expect(fields.nth(3)).toBeHidden()
  await page.getByText('2 more pictures').click()
  for (const [index, words] of ['One', 'Two', 'Three', 'Four'].entries()) await fields.nth(index).fill(words)
  await page.getByRole('button', { name: 'Save and check again' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('One picture is waiting for your words.', { timeout: 25_000 })
  await page.getByText('Code change').click()
  for (const words of ['One', 'Two', 'Three', 'Four']) await expect(page.locator('.diff')).toContainText('alt="' + words + '"')
})

test('a long check can show its result early, and repeats share one entry', async ({ page }) => {
  await check(page, longPage)
  await page.getByRole('button', { name: 'Show the result now' }).click({ timeout: 40_000 })
  await expect(page.locator('.speech')).toContainText('The check ended early.', { timeout: 15_000 })
  // The board names the first few and counts the rest.
  expect(await page.locator('.tray-waiting li').count()).toBeLessThan(12)
  await expect(page.locator('.tray-waiting .tray-more')).toContainText('more')
  await page.getByRole('button', { name: 'See what is left' }).click()
  await expect(page.getByRole('heading', { name: 'Not tried' })).toBeVisible()
  const places = page.locator('.group-left .places').first()
  await places.locator('summary').click()
  await places.getByRole('button', { name: 'Show it on the page' }).first().click()
  await expect(page.locator('.result-stage')).toBeFocused()
  await expectNoOverflow(page)
})

test('a finished result survives a reload, the back button and a language change', async ({ page }) => {
  await check(page, bookingPage)
  await finish(page)
  await page.getByRole('button', { name: 'Approve the fix' }).click()
  await expect(page.getByRole('slider')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Everything we found works by keyboard.')
  // A window behind a filled-in form was never seen, so the page asks for a last look instead of promising it all works.
  await expect(page.getByText('may still hide a barrier')).toBeVisible()
  // The repaired page comes first for whoever brought one.
  await expect(page.locator('.result-actions .button-primary')).toHaveText('Download page')
  await expect(page.getByText('You approved this fix.')).toBeVisible()
  // This page keeps to the left, so the divider starts there and both sides show the repair.
  await expect.poll(async () => Number(await page.getByRole('slider').inputValue())).toBeLessThan(50)
  await page.getByRole('slider').fill('50')
  await page.getByRole('slider').press('ArrowRight')
  await page.getByRole('button', { name: /Switch to Traditional Chinese/ }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hant')
  await expect(page.getByRole('slider')).toHaveValue('55')
  await page.goBack()
  await expect(page).toHaveURL('/run/your-page')
  await page.goForward()
  await expect(page).toHaveURL('/run/your-page/result')
  await expectNoOverflow(page)
})

test('a page cannot reach the network, leave its frame or read this site', async ({ page }) => {
  await page.route('https://example.invalid/**', (route) => route.abort())
  await check(page, hostile)
  await finish(page)
  await expect(page).toHaveURL('/run/your-page')
  expect(await page.evaluate(() => [localStorage.getItem('stolen'), document.title.includes('taken')])).toEqual([null, false])
})

const unclear = wrap('<div id="mystery" role="button" tabindex="0">Mystery</div><button id="hello">Say hello</button><p id="out" role="status"></p>',
  "document.getElementById('mystery').addEventListener('click', () => { window.used = true }); document.getElementById('hello').addEventListener('click', () => { document.getElementById('out').textContent = 'Hello.' })")
const pictured = wrap(`<img id="boat" src="${picture}"><button id="hello">Say hello</button><p id="out" role="status"></p>`,
  "document.getElementById('hello').addEventListener('click', () => { document.getElementById('out').textContent = 'Hello.' })")
const gallery = wrap([1, 2, 3, 4, 5].map((n) => `<img id="boat-${n}" src="${picture}">`).join('') + '<button id="hello">Say hello</button><p id="out" role="status"></p>',
  "document.getElementById('hello').addEventListener('click', () => { document.getElementById('out').textContent = 'Hello.' })")
const hostile = wrap('<button id="hello">Say hello</button><p id="out" role="status"></p>', `
  try { parent.document.title = 'taken' } catch {}
  try { localStorage.setItem('stolen', '1') } catch {}
  document.getElementById('hello').addEventListener('click', () => { document.getElementById('out').textContent = 'Hello.' })`)

test('the source of a site that is not built yet gets advice instead of a list of files', async ({ page }) => {
  await page.goto('/your-page')
  const file = (name: string, text: string) => ({ name, mimeType: '', buffer: Buffer.from(text) })
  await page.locator('input[type=file]').first().setInputFiles([
    file('index.html', '<!doctype html><title>Tea</title><div id="root"></div><script type="module" src="/src/main.jsx"></script>')])
  await expect(page.locator('.own-files')).toContainText('choose the new folder, usually dist')
  await expect(page.locator('.own-missing')).toHaveCount(0)
})
