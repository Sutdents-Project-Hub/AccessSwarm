import { readFile } from 'node:fs/promises'
import { bookingPage, expect, expectNoOverflow, firstRejection, start, tabTo, test, waitForPath } from './support'

// Each test walks the whole path at normal playback speed.
test.describe.configure({ timeout: 90_000 })

const projectFile = { name: 'ocean-lab.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') }

test('a visitor finishes the five steps with a mouse', async ({ page }) => {
  await page.goto('/')
  await waitForPath(page)
  // 1. The first Tab lands in the form and the upload box is skipped.
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.type('Ocean Lab')
  await expect(start(page).locator('#team')).toHaveValue('Ocean Lab')
  await page.keyboard.press('Tab')
  await expect(page.locator('.mark-tag')).toHaveText('Tab jumped over the upload box')
  await page.keyboard.press('Enter')
  await expect(page.locator('.deck-note')).toContainText('You are stuck')

  // 2. The first repair comes back. 3. The next one passes and the file arrives.
  await page.getByRole('link', { name: 'Send in the swarm' }).click()
  await expect(page).toHaveURL('/run/science-fair')
  await expect(page.locator('.card-fail')).toBeVisible(firstRejection)
  await expect(page.locator('.speech')).toContainText('Sent back.')
  await expect(page.getByRole('button', { name: 'Approve the fix' })).toBeVisible({ timeout: 25_000 })
  await expect(page.frameLocator('.run-stage iframe').locator('#confirmation')).toContainText('project.pdf received')

  // 4. The divider shows both versions. The code change can be read.
  await page.getByRole('button', { name: 'Approve the fix' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The keyboard gets through.')
  await expect(page.getByText('You approved this fix.')).toBeVisible()
  const divider = page.getByRole('slider')
  const box = (await divider.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + 200)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.2, box.y + 200, { steps: 5 })
  await page.mouse.up()
  expect(Number(await divider.inputValue())).toBeLessThan(35)
  await page.getByText('Code change').click()
  await expect(page.locator('.diff')).toContainText('tabindex="0"')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download patch' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('accessswarm-science-fair.patch')
  expect(await readFile(await file.path(), 'utf8')).toContain('+')

  // 5. Their own page.
  await page.getByRole('link', { name: 'Your page', exact: true }).click()
  await page.getByText('Paste HTML instead').click()
  await page.getByLabel('HTML of your page').fill(bookingPage)
  await page.getByRole('button', { name: 'Check my page' }).click()
  await expect(page).toHaveURL('/run/your-page')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Boat hire')
  await page.getByRole('button', { name: 'Skip to the end' }).click()
  await expect(page.getByRole('button', { name: 'Approve the fix' })).toBeVisible({ timeout: 25_000 })
})

test('the same five steps work with a keyboard alone', async ({ page }) => {
  // Playwright hands over the file window only after its first listener is in place. Without this
  // early one, about a third of the Enter presses in a stress run opened a window nobody saw.
  page.on('filechooser', () => {})
  await page.goto('/')
  await waitForPath(page)
  await page.keyboard.press('Tab')
  await expect(start(page).locator('#service-details')).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.type('Ocean Lab')
  await page.keyboard.press('Tab')
  await expect(start(page).locator('#send')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('.deck-note')).toContainText('You are stuck')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('link', { name: 'Send in the swarm' })).toBeFocused()
  await page.keyboard.press('Enter')

  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await expect(page.locator('.card-fail')).toBeVisible(firstRejection)
  const approve = page.getByRole('button', { name: 'Approve the fix' })
  await expect(approve).toBeVisible({ timeout: 25_000 })
  await tabTo(page, approve)
  await page.keyboard.press('Enter')

  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  const divider = page.getByRole('slider')
  await tabTo(page, divider)
  await expect(divider).toHaveValue('50')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(divider).toHaveValue('40')

  // The repaired page takes a real file from the real key.
  await tabTo(page, page.getByRole('button', { name: 'Try it yourself' }))
  await page.keyboard.press('Enter')
  const repaired = page.frameLocator('.try iframe')
  await expect(page.locator('.try iframe')).toHaveCSS('opacity', '1')
  await tabTo(page, page.locator('.try iframe'))
  for (let count = 0; count < 6 && !await repaired.locator('#upload').evaluate((node) => node === document.activeElement); count++) await page.keyboard.press('Tab')
  await expect(repaired.locator('#upload')).toBeFocused()
  const chooser = page.waitForEvent('filechooser')
  await page.keyboard.press('Enter')
  await (await chooser).setFiles(projectFile)
  await expect(page.getByRole('status').filter({ hasText: 'ocean-lab.pdf arrived.' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: /Compare/ })).toBeFocused()
  await page.keyboard.press('Enter')

  const code = page.locator('.result-more summary').first()
  await tabTo(page, code)
  await page.keyboard.press('Enter')
  await expect(page.locator('.diff')).toBeVisible()

  await tabTo(page, page.getByRole('link', { name: 'Your page', exact: true }))
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bring your own page')
  await tabTo(page, page.locator('summary', { hasText: 'Paste HTML instead' }))
  await page.keyboard.press('Enter')
  await tabTo(page, page.getByLabel('HTML of your page'))
  await page.keyboard.insertText(bookingPage)
  await tabTo(page, page.getByRole('button', { name: 'Check my page' }))
  await page.keyboard.press('Enter')
  await tabTo(page, page.getByRole('button', { name: 'Skip to the end' }))
  await page.keyboard.press('Enter')
  await expect(approve).toBeVisible({ timeout: 25_000 })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('the on-screen keys show the barrier and the swarm repairs it', async ({ page }) => {
    await page.goto('/')
    await waitForPath(page)
    await expect(page.getByRole('link', { name: 'Send in the swarm' })).toBeInViewport({ ratio: 1 })
    const tab = page.getByRole('button', { name: /^Tab,/ })
    await tab.tap()
    await expect(page.locator('.dot')).toHaveCount(1)
    await tab.tap()
    await expect(page.locator('.dot')).toHaveCount(2)
    await start(page).locator('#team').tap()
    await page.keyboard.type('Ocean Lab')
    await tab.tap()
    await expect(page.locator('.mark-tag')).toHaveText('Tab jumped over the upload box')
    await page.getByRole('button', { name: 'Enter', exact: true }).tap()
    await expect(page.locator('.deck-note')).toContainText('You are stuck')
    await expectNoOverflow(page)
    await page.getByRole('link', { name: 'Send in the swarm' }).tap()
    await expect(page.locator('.card-fail')).toBeVisible(firstRejection)
    await expectNoOverflow(page)
    await page.getByRole('button', { name: 'Approve the fix' }).tap({ timeout: 25_000 })
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The keyboard gets through.')
    await expectNoOverflow(page)
  })
})
