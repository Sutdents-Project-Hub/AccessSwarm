import { expect, test } from '@playwright/test'
import { checkTabOrder, openHarness, replayWithKeys, runEngine } from '../cli/browser'
import { developmentSites, originalSites } from '../src/sites'
import { channel } from '../src/engine/page/protocol'

const url = 'http://127.0.0.1:5181/cli/harness.html'

for (const site of originalSites) {
  test(site.id + ' starts with the same computed and real Tab order', async ({ page }) => {
    await openHarness(page, url)
    const order = await checkTabOrder(page, { mode: 'fixture', html: site.html })
    expect(order.actual).toEqual(order.expected)
    expect(order.actual.length).toBeGreaterThan(0)
  })
}

for (const site of developmentSites.filter((entry) => !entry.seeded.length)) {
  test(site.id + ' stays unchanged and passes real key replay', async ({ page }) => {
    await openHarness(page, url)
    const source = { mode: 'fixture', html: site.html } as const
    const run = await runEngine(page, source, site.tasks, 'swarm')
    expect(run.diff).toBe('')
    expect(run.html).toBe(site.html)
    expect((await replayWithKeys(page, source, site.tasks[0])).pass).toBe(true)
  })
}

test('native selection and focus repair preserve the orchard booking', async ({ page }) => {
  await openHarness(page, url)
  const site = developmentSites.find((entry) => entry.id === 'orchard')!
  const source = { mode: 'fixture', html: site.html } as const
  const result = await runEngine(page, source, site.tasks, 'swarm')
  expect(result.remaining).toEqual([])
  expect((await replayWithKeys(page, { ...source, html: result.html }, site.tasks[0])).pass).toBe(true)
  await expect(page.frameLocator('#preview iframe').locator('#confirmation')).toHaveText('Two places reserved for Sunday.')
})

test('clinic mouse replay proves Escape must restore focus to the opener', async ({ page }) => {
  await openHarness(page, url)
  const site = developmentSites.find((entry) => entry.id === 'clinic')!
  const source = { mode: 'fixture', html: site.html } as const
  const result = await runEngine(page, source, site.tasks, 'swarm')
  expect(result.events.find((event) => event.type === 'explorer.completed')?.data.barriers)
    .toContainEqual(expect.objectContaining({ kind: 'focus-trap', selector: '#policy-note' }))
  expect((await replayWithKeys(page, { ...source, html: result.html }, site.tasks[0])).pass).toBe(true)
})

test('imported scripts run with an opaque origin and blocked external resources', async ({ page }) => {
  await openHarness(page, url)
  const requests: string[] = []
  await page.route('**://outside.invalid/**', (route) => {
    requests.push(route.request().url())
    return route.abort()
  })
  const source = {
    mode: 'user',
    html: `<!doctype html><html lang="en"><head><title>Import safety</title>
      <meta http-equiv="refresh" content="0;url=https://outside.invalid/refresh">
      <style>@import url(https://outside.invalid/style.css)</style>
      </head><body><main id="safe">
      <img src="https://outside.invalid/image.svg" alt="Illustration">
      <iframe src="https://outside.invalid/frame"></iframe>
      <form action="https://outside.invalid/form"><button id="submit">Send</button></form>
      <p id="mark">intact</p>
      <button id="inline" onclick="document.getElementById('mark').textContent='handler ran'">Inline handler</button>
      <script>
        document.getElementById('mark').textContent = 'script ran';
        try { parent.document.body.textContent = 'changed'; } catch (error) { document.body.dataset.parent = error.name; }
        try { localStorage.getItem('private'); } catch (error) { document.body.dataset.storage = error.name; }
        fetch('https://outside.invalid/fetch').catch(() => { document.body.dataset.fetch = 'blocked'; });
        const nested = document.createElement('iframe');
        nested.src = 'https://outside.invalid/nested';
        document.body.append(nested);
        parent.postMessage({channel:'accessswarm-page-v1',nonce:crypto.randomUUID(),id:1,command:'path',result:[]}, '*');
      </script></main></body></html>`,
  } as const
  const path = await page.evaluate((value) => window.accessSwarmHarness.mount(value), source)
  expect(path.map((node) => node.selector)).toContain('#inline')
  const host = page.locator('#preview iframe')
  await expect(host).toHaveAttribute('sandbox', 'allow-scripts')
  const frame = page.frameLocator('#preview iframe')
  await expect(frame.locator('iframe,meta[http-equiv=refresh],link')).toHaveCount(0)
  await expect(frame.locator('#mark')).toHaveText('script ran')
  await expect(frame.locator('body')).toHaveAttribute('data-parent', 'SecurityError')
  await expect(frame.locator('body')).toHaveAttribute('data-storage', 'SecurityError')
  await expect(frame.locator('body')).toHaveAttribute('data-fetch', 'blocked')
  await frame.locator('#inline').press('Enter')
  await frame.locator('#submit').press('Enter')
  await expect(frame.locator('#mark')).toHaveText('handler ran')
  expect(requests).toEqual([])
})

test('scripted self-navigation cannot contact a destination and the preview remains usable', async ({ page }) => {
  await openHarness(page, url)
  const requests: string[] = []
  await page.route('**://outside.invalid/**', (route) => {
    requests.push(route.request().url())
    return route.abort()
  })
  await page.evaluate(() => window.accessSwarmHarness.mount({
    mode: 'user',
    html: `<button id="go" onclick="Reflect.get(location, 'replace').call(location, 'https://outside.invalid/navigation')">Navigate</button>`,
  }))
  await page.frameLocator('#preview iframe').locator('#go').press('Enter')
  await expect(page.frameLocator('#preview iframe').locator('#go')).toBeVisible()
  expect(requests).toEqual([])
  await page.evaluate(() => window.accessSwarmHarness.mount({ mode: 'user', html: '<button id="again">Again</button>' }))
  await expect(page.frameLocator('#preview iframe').locator('#again')).toBeVisible()
})

test('an infinite source loop reports the stall and the app remains usable', async ({ page }) => {
  await openHarness(page, url)
  await expect(page.evaluate(() => window.accessSwarmHarness.mount({
    mode: 'user', html: '<script>while (true) {}</script>',
  }))).rejects.toThrow(/did not yield|stopped responding/)
  await expect(page.locator('#preview iframe')).toHaveCount(0)
  await page.evaluate(() => window.accessSwarmHarness.mount({ mode: 'user', html: '<p id="again">Still here</p>' }))
  await expect(page.frameLocator('#preview iframe').locator('#again')).toHaveText('Still here')
})

test('the bridge rejects a wrong source, stale nonce and malformed response', async ({ page }) => {
  await openHarness(page, url)
  await page.evaluate(() => window.accessSwarmHarness.mount({ mode: 'user', html: '<p id="value">expected</p>' }))
  const nonce = await page.locator('#preview iframe').evaluate((element) => {
    const srcdoc = (element as HTMLIFrameElement).srcdoc
    return new DOMParser().parseFromString(srcdoc, 'text/html').querySelector('script')?.getAttribute('nonce')
  })
  const results = await page.evaluate(async ({ channel, nonce }) => {
    const candidate = document.querySelector<HTMLIFrameElement>('#preview iframe')?.contentWindow
    const results: boolean[] = []
    const predicate = { kind: 'text', selector: '#value', includes: 'forged' } as const
    const mutations = [
      { source: window, token: nonce, result: true, origin: 'null' },
      { source: candidate, token: crypto.randomUUID(), result: true, origin: 'null' },
      { source: candidate, token: nonce, result: 'true', origin: 'null' },
      { source: candidate, token: nonce, result: true, origin: location.origin },
    ]
    for (const [index, entry] of mutations.entries()) {
      const check = window.accessSwarmHarness.check(predicate)
      await Promise.resolve()
      dispatchEvent(new MessageEvent('message', {
        origin: entry.origin, source: entry.source,
        data: { channel, nonce: entry.token, id: 2 + index, command: 'check', result: entry.result },
      }))
      results.push(await check)
    }
    return results
  }, { channel, nonce })
  expect(results).toEqual([false, false, false, false])
  expect(await page.evaluate(() => window.accessSwarmHarness.check({ kind: 'text', selector: '#value', includes: 'expected' }))).toBe(true)
})

test('the app imports pasted and local HTML, repairs it, and downloads a diff', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Page to check').selectOption('custom')
  await page.getByRole('button', { name: 'Run engine' }).press('Enter')
  await expect(page.getByRole('alert')).toContainText('Enter HTML')
  await page.getByLabel('Paste HTML').fill(`<!doctype html><html lang="en"><head><title>Local booking</title></head><body>
    <main><h1>Book a room</h1><form><input id="email" type="email" name="contact-email" required>
    <button id="book">Book</button></form></main></body></html>`)
  await page.getByRole('button', { name: 'Run engine' }).press('Enter')
  await expect(page.getByText('2 of 2 simulated tasks passed.')).toBeVisible({ timeout: 15_000 })
  await page.getByText('Unified diff').press('Enter')
  await expect(page.locator('pre')).toContainText('aria-label="contact email"')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download diff' }).press('Enter')
  expect((await download).suggestedFilename()).toBe('accessswarm.patch')
  await page.getByLabel('Or select an HTML file').setInputFiles({
    name: 'page.html', mimeType: 'text/html', buffer: Buffer.from('<main><h1>Local file</h1><button>Open</button></main>'),
  })
  await expect(page.getByLabel('Paste HTML')).toHaveValue(/Local file/)
  await page.getByRole('button', { name: 'Run engine' }).press('Enter')
  await expect(page.getByText('No observed click effect on 1 control.')).toBeVisible()
})
