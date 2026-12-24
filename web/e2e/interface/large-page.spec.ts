import { bookingPage, expect, test } from './support'

/** Our own limit is 1 MiB for the visitor's file. What the preview adds must not count. */
const sized = (bytes: number, letter: string) => {
  const room = bytes - Buffer.byteLength(bookingPage) - Buffer.byteLength('<!---->')
  const page = bookingPage + '<!--' + letter.repeat(Math.floor(room / Buffer.byteLength(letter))) + '-->'
  expect(Buffer.byteLength(page)).toBeGreaterThan(bytes - 3)
  return Buffer.from(page)
}

for (const [name, file] of [['letters of one byte', sized(1_048_500, 'a')], ['letters of three bytes', sized(1_048_576, '字')]] as const) {
  test('a page just below 1 MB has a preview on every screen: ' + name, async ({ page }) => {
    test.setTimeout(90_000)
    await page.goto('/your-page')
    await page.locator('input[type=file]').first().setInputFiles({ name: 'boats.html', mimeType: 'text/html', buffer: file })
    await page.getByRole('button', { name: 'Check my page' }).click()
    const heading = () => page.frameLocator('iframe:visible').first().getByRole('heading', { name: 'Hire a boat' })
    await expect(heading()).toBeVisible({ timeout: 25_000 })
    await page.getByRole('button', { name: 'Skip to the end' }).click()
    await expect(page.locator('.finish')).toBeVisible({ timeout: 40_000 })
    await page.getByRole('button', { name: 'See what is left' }).click()
    await expect(page).toHaveURL('/run/your-page/result')
    await expect(heading()).toBeVisible({ timeout: 25_000 })
    await page.getByRole('button', { name: 'Try it yourself' }).first().click()
    await expect(heading()).toBeVisible({ timeout: 25_000 })
  })
}
