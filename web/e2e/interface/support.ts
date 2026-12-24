import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test as base, expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import type { AxeResults } from 'axe-core'

const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')

/** Every test fails on a console error, a page error or a request to another host. */
export const test = base.extend<{ quiet: string[] }>({
  quiet: [async ({ page, baseURL }, use) => {
    const problems: string[] = []
    page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) problems.push(message.type() + ': ' + message.text()) })
    page.on('pageerror', (error) => problems.push('page error: ' + error.message))
    page.on('request', (request) => {
      const url = new URL(request.url())
      if (/^https?:$/.test(url.protocol) && url.origin !== baseURL) problems.push('outside request: ' + request.url())
    })
    await use(problems)
    expect(problems).toEqual([])
  }, { auto: true }],
})
export { expect }

export const setLanguage = (page: Page, language: 'en' | 'zh-Hant') =>
  page.addInitScript((value) => { try { localStorage.setItem('accessswarm.language', value) } catch { /* Sandboxed frames have no storage. */ } }, language)

/** Moves on with Tab only, the way a keyboard visitor does. */
export async function tabTo(page: Page, target: Locator, limit = 60) {
  for (let count = 0; count < limit; count++) {
    // During a check the browser's focus is in a hidden frame, and the visitor's place is marked instead.
    if (await target.evaluate((element) => element === element.ownerDocument.activeElement || element.hasAttribute('data-held'))) return
    await page.keyboard.press('Tab')
    // Quick for a person. Sixty presses within 200 ms only pile up while a hidden frame is busy.
    await page.waitForTimeout(60)
  }
  throw new Error('Tab did not reach ' + target)
}

export async function expectNoOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
}

/** Checks our own screens. Tested pages are broken on purpose, so frames stay out. */
export async function expectNoViolations(page: Page) {
  await page.evaluate(axeSource)
  const results = await page.evaluate(async () => {
    const { axe } = window as unknown as { axe: { run: (root: Document, options: object) => Promise<AxeResults> } }
    // Fades and slides change colours for a moment. Judge the finished picture.
    await Promise.all(document.getAnimations().filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
      .map((animation) => animation.finished.catch(() => undefined)))
    return axe.run(document, { iframes: false })
  })
  expect(results.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map((node) => node.target.join(' ') + ' ' + (node.any[0]?.message ?? '')) }))).toEqual([])
}

export const start = (page: Page) => page.frameLocator('.laptop iframe')
export const waitForPath = (page: Page) => expect(page.locator('.laptop iframe')).toHaveCSS('opacity', '1')

/** A small page with one barrier, written for these tests. */
export const bookingPage = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Boat hire</title></head><body><main>
<h1>Hire a boat</h1><div id="book" style="padding:12px;border:1px solid #333;width:200px">Book a boat</div><p id="note" role="status"></p>
<script>document.getElementById('book').addEventListener('click', () => { document.getElementById('note').textContent = 'Boat booked.' })</script>
</main></body></html>`

/**
 * The first rejection is shown after about 7 s of playback plus the engine's own work.
 * Measured 12 to 17 s while other jobs kept every core of the test machine busy.
 */
export const firstRejection = { timeout: 30_000 }

export const wrap = (body: string, script = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Test page</title></head><body><main><h1>Test page</h1>${body}</main><script>${script}</script></body></html>`
/** The same two problems thirty times over, as on a long real page. */
export const longPage = wrap(Array.from({ length: 30 }, (_, n) => `<p style="color:#aaa">Faint line ${n}</p><div class="open" data-n="${n}" style="cursor:pointer">Open part ${n}</div>`).join('') + '<p id="out" role="status"></p>',
  "for (const part of document.querySelectorAll('.open')) part.addEventListener('click', () => { document.getElementById('out').textContent = 'Part ' + part.dataset.n })")
/** Enough controls to keep a check busy for a while. */
export const manyControls = wrap(Array.from({ length: 40 }, (_, n) => `<div id="item${n}" onclick="this.textContent='done'">Buy ${n}</div>`).join(''))
/** Five pictures without words and nothing to operate. */
export const pictures = wrap([1, 2, 3, 4, 5].map((n) => `<img id="photo-${n}" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60'%3E%3Crect width='60' height='60' fill='teal'/%3E%3C/svg%3E">`).join('')).replace('<script></script>', '')
