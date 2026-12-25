import { readFileSync } from 'node:fs'
import { bookingPage, expect, expectNoOverflow, expectNoViolations, firstRejection, longPage, manyControls, pictures, setLanguage, tabTo, test, waitForPath } from './support'
import type { Page } from '@playwright/test'

const sizes = [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]
const mixed = bookingPage.replace('<p id="note"', '<div id="odd" role="button" tabindex="0">Odd one</div><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><p id="note"')
  .replace("<script>", "<script>document.getElementById('odd').addEventListener('click', () => { window.odd = 1 });")

const finish = async (page: Page) => {
  await page.locator('.skip-end').click()
  await expect(page.locator('.finish')).toBeVisible({ timeout: 25_000 })
}
const add = async (page: Page, html: string) => {
  await page.goto('/your-page')
  await page.locator('input[type=file]').first().setInputFiles({ name: 'page.html', mimeType: 'text/html', buffer: Buffer.from(html) })
  await page.locator('.own .button-large').click()
}
const states: Record<string, (page: Page) => Promise<void>> = {
  start: async (page) => { await page.goto('/'); await waitForPath(page) },
  'start, stuck': async (page) => {
    await page.goto('/')
    await waitForPath(page)
    for (const key of ['Tab', 'Tab', 'O', 'Tab', 'Enter']) await page.keyboard.press(key)
    await expect(page.locator('.mark-tag')).toBeVisible()
  },
  sites: async (page) => {
    await page.goto('/sites')
    await page.locator('.site').first().scrollIntoViewIfNeeded()
    await expect(page.locator('.thumb .dot').first()).toBeVisible()
  },
  'sites, nothing found': async (page) => { await page.goto('/sites'); await page.getByRole('searchbox').fill('zzzz'); await expect(page.locator('.none')).toBeVisible() },
  'run, sent back': async (page) => { await page.goto('/run/science-fair'); await expect(page.locator('.card-fail')).toBeVisible(firstRejection); await page.locator('.controls .round').click() },
  'run, finished': async (page) => {
    await page.goto('/run/science-fair')
    await finish(page)
    for (const summary of await page.locator('.run-swarm summary').all()) await summary.click()
  },
  result: async (page) => {
    await page.goto('/run/science-fair/result')
    await expect(page.locator('.compare .dot').first()).toBeAttached({ timeout: 15_000 })
    for (const summary of await page.locator('.result-more summary').all()) await summary.click()
  },
  'result, try it': async (page) => { await page.goto('/run/science-fair/result'); await page.locator('.stage-note .button').click(); await expect(page.locator('.try iframe')).toHaveCSS('opacity', '1') },
  'your page': async (page) => { await page.goto('/your-page'); for (const summary of await page.locator('.own summary').all()) await summary.click(); await page.locator('.own .button-large').click(); await expect(page.locator('.error')).toBeVisible() },
  'your page, several files': async (page) => {
    await page.goto('/your-page')
    const about = { name: 'about.html', mimeType: 'text/html', buffer: Buffer.from('<p>About</p>') }
    const [index, script] = ['index.html', 'js/app.js'].map((name) => ({ name: name.split('/').at(-1)!, mimeType: '', buffer: readFileSync(new URL('./bake-sale/' + name, import.meta.url)) }))
    await page.locator('input[type=file]').first().setInputFiles([about, index, script])
    await expect(page.locator('.own-which select')).toBeVisible()
    await expect(page.locator('.own-missing')).toBeVisible()
  },
  'your page, open ends': async (page) => {
    await page.goto('/your-page')
    await page.locator('.own summary').first().click()
    await page.locator('#paste').fill(mixed)
    await page.locator('.own .button-large').click()
    await finish(page)
    await page.locator('.finish .button-large').click()
    await expect(page.locator('.group-words')).toBeVisible()
    await expect(page.locator('.group-people')).toBeVisible()
  },
  'your page, long and ended early': async (page) => {
    await page.goto('/your-page')
    await page.locator('.own summary').first().click()
    await page.locator('#paste').fill(longPage)
    await page.locator('.own .button-large').click()
    await page.locator('.run-head .button').first().click({ timeout: 40_000 })
    await expect(page.locator('.finish')).toBeVisible({ timeout: 15_000 })
    await page.locator('.finish .button-large').click()
    for (const summary of await page.locator('.places summary').all()) await summary.click()
  },
  'your page, stopped': async (page) => {
    await add(page, manyControls)
    await page.locator('.run-head .button-quiet').click()
    await expect(page.locator('.message .button')).toHaveCount(3)
  },
  'your page, not finished': async (page) => {
    await add(page, manyControls)
    await page.locator('.run-head .button').first().click({ timeout: 40_000 })
    await expect(page.locator('.finish')).toBeVisible({ timeout: 15_000 })
    await expectNoOverflow(page)
    await page.locator('.finish .button-large').click()
    await expect(page.locator('.group-left .button')).toBeVisible()
  },
  'your page, described pictures': async (page) => {
    await add(page, pictures)
    await finish(page)
    await page.locator('.finish .button-large').click()
    await page.locator('.words summary').click()
    await expect(page.locator('.words input').last()).toBeVisible()
    for (const field of await page.locator('.words input').all()) await field.fill('Words for this picture')
    await page.locator('.words > .button').click()
    await expect(page.locator('.group-words')).toHaveCount(0, { timeout: 25_000 })
    await page.goBack()
    await expect(page.locator('.tray-done li')).toHaveCount(5)
  },
  results: async (page) => { await page.goto('/results'); await expect(page.locator('.version').first()).toBeVisible(); for (const summary of await page.locator('.results summary').all()) await summary.click() },
  'results, barriers': async (page) => { await page.goto('/results?show=repair'); await expect(page.locator('.unit').first()).toBeVisible() },
  'no such page': async (page) => { await page.goto('/nowhere'); await expect(page.locator('.message')).toBeVisible() },
  'no page yet': async (page) => {
    await page.goto('/')
    await page.evaluate(() => sessionStorage.clear())
    await page.goto('/run/your-page')
    await expect(page.locator('.message')).toBeVisible()
  },
}

for (const language of ['en', 'zh-Hant'] as const) {
  for (const [name, open] of Object.entries(states)) {
    test(`${name} is accessible and fits every width in ${language}`, async ({ page }) => {
      test.setTimeout(60_000)
      await setLanguage(page, language)
      await page.setViewportSize(sizes[2])
      await open(page)
      await expect(page.locator('html')).toHaveAttribute('lang', language)
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
      for (const size of sizes) {
        await page.setViewportSize(size)
        await expectNoOverflow(page)
        await expectNoViolations(page)
      }
    })
  }
}

test('the results open with pages the swarm had never met and repeat what the files say', async ({ page }) => {
  await page.goto('/results')
  const cards = page.locator('.versions-new .version')
  await expect(cards.first()).toBeVisible()
  for (const [place, name] of ['heldout-round-1', 'heldout-round-2', 'others', 'heldout-round-3'].entries()) {
    const { summary } = JSON.parse(readFileSync(new URL('../../bench/results/' + name + '.json', import.meta.url), 'utf8')) as {
      summary: { method: string; keyboardTasksFinished: { numerator: number; denominator: number } }[]
    }
    const scores = summary.filter(({ method }) => method !== 'single-pass' || !summary.some((entry) => entry.method === 'single-pass-best'))
      .map(({ keyboardTasksFinished: { numerator, denominator } }) => numerator + ' of ' + denominator)
    await expect(cards.nth(place).locator('.score')).toHaveText(scores)
  }
  await expect(cards.locator('.tag')).toHaveText(['Version 1', 'Version 3', 'Version 3', 'Version 4'])
})

for (const [name, open] of Object.entries(states)) test(name + ' is usable at 200% and 400% zoom', async ({ page }) => {
  // Each visit starts its own check, so a run screen takes two full runs here.
  test.setTimeout(60_000)
  // Zooming a 1280 x 1024 window leaves this many CSS pixels.
  for (const size of [{ width: 640, height: 512 }, { width: 320, height: 256 }]) {
    await page.setViewportSize(size)
    await open(page)
    await expectNoOverflow(page)
    // Fixed bars may not cover more than a third of the window.
    const covered = await page.evaluate(() => [...document.querySelectorAll('.shell, .shell-nav')]
      .filter((bar) => getComputedStyle(bar).position === 'fixed').reduce((sum, bar) => sum + bar.getBoundingClientRect().height, 0) / innerHeight)
    expect(covered).toBeLessThan(0.34)
    // The next visit starts without the page this one added.
    await page.evaluate(() => sessionStorage.clear())
  }
})

test('the path and the states stay visible with Windows contrast colours', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await states['start, stuck'](page)
  const styles = await page.evaluate(() => {
    const line = getComputedStyle(document.querySelector('.hop-jump .hop-line-top')!)
    return { dashed: line.strokeDasharray, stroke: line.stroke, button: getComputedStyle(document.querySelector('.home-action')!).borderTopWidth }
  })
  expect(styles.dashed).not.toBe('none')
  expect(styles.stroke).toBe('rgb(255, 190, 92)')
  expect(styles.button).toBe('4px')
  await states['run, finished'](page)
  await expect(page.locator('.finish .button-large')).toBeVisible()
})

test('nothing moves on its own when reduced motion is on, and playback still works', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/run/science-fair')
  await expect(page.locator('.card-fail')).toBeVisible(firstRejection)
  expect(await page.evaluate(() => document.getAnimations().filter((animation) => Number(animation.effect?.getComputedTiming().duration) > 50).length)).toBe(0)
  await finish(page)
})

test('switching the language keeps a running check where it is', async ({ page }) => {
  await page.goto('/run/science-fair')
  await expect(page.locator('.card-fail')).toBeVisible(firstRejection)
  await page.getByRole('button', { name: 'Pause' }).click()
  const position = await page.getByRole('slider').inputValue()
  await page.getByRole('button', { name: /Switch to Traditional Chinese/ }).click()
  await expect(page.locator('.speech')).toContainText('退回重修。')
  await expect(page.getByRole('slider')).toHaveValue(position)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hant')
})

test('playback can be paused, moved and replayed', async ({ page }) => {
  await page.goto('/run/science-fair')
  await page.getByRole('button', { name: 'Skip to the end' }).click()
  await expect(page.locator('.finish')).toBeVisible({ timeout: 25_000 })
  const position = page.getByRole('slider')
  const last = Number(await position.inputValue())
  await position.press('ArrowLeft')
  await expect(position).toHaveValue(String(last - 1))
  await expect(page.locator('.finish')).toHaveCount(0)
  await position.press('End')
  await page.getByRole('button', { name: 'Watch again' }).click()
  await expect(page.locator('.speech')).toBeVisible()
  await page.getByRole('radio', { name: '2×' }).check()
  await expect(page.locator('.card-fail')).toBeVisible({ timeout: 10_000 })
})

test('pages can be searched and filtered, and each opens its own address', async ({ page }) => {
  await page.goto('/sites')
  const cards = page.locator('.site')
  await expect(cards.first()).toBeVisible()
  const total = await cards.count()
  expect(total).toBeGreaterThanOrEqual(14)
  await page.getByRole('radio', { name: /Hard to see/ }).check()
  expect(await cards.count()).toBeLessThan(total)
  await page.getByRole('radio', { name: /^All/ }).check()
  await page.getByRole('searchbox').fill('library')
  await expect(cards).toHaveCount(1)
  await cards.first().click()
  await expect(page).toHaveURL('/run/library')
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pick a page to repair')
})

test('the tested page never traps the keyboard', async ({ page }) => {
  await page.goto('/')
  await waitForPath(page)
  // Forward through the page and out to the button behind it.
  await tabTo(page, page.locator('.home-action'), 20)
  // Backwards through the page and out to the navigation before it.
  await page.keyboard.press('Shift+Tab')
  for (let count = 0; count < 20 && !await page.locator('.language').evaluate((node) => node === document.activeElement); count++) await page.keyboard.press('Shift+Tab')
  await expect(page.locator('.language')).toBeFocused()
})

test('a missing result file leads to a way to try again', async ({ page, quiet }) => {
  await page.route('**/assets/*.json', (route) => route.abort())
  await page.goto('/results')
  await expect(page.getByRole('alert')).toContainText('could not be read')
  await page.unroute('**/assets/*.json')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.version').first()).toBeVisible()
  // The browser itself logs the requests this test blocked.
  quiet.splice(0, quiet.length, ...quiet.filter((entry) => !entry.includes('Failed to load resource')))
})
