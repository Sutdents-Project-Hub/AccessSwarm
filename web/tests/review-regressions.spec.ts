import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { checkTabOrder, openHarness, replayWithKeys, runEngine } from '../cli/browser'
import { siteSchema, type Source } from '../src/engine/contracts'

const url = '/cli/harness.html'
const reviewed = (id: string) => siteSchema.parse(JSON.parse(readFileSync('bench/review/' + id + '.json', 'utf8')))
const documentOf = (body: string, head = '') =>
  `<!doctype html><html lang="en"><head><title>Page</title>${head}</head><body><main><h1>Page</h1>${body}</main></body></html>`

/** Opens an exported page on its own, without the AccessSwarm sandbox, and lists every other address it asks for. */
async function openExport(page: Page, html: string) {
  const other: string[] = []
  const alone = await page.context().newPage()
  await alone.route('**/*', (route) => {
    if (route.request().url() === 'http://exported.test/') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    other.push(route.request().url())
    return route.abort()
  })
  await alone.goto('http://exported.test/')
  return { alone, other }
}

async function tabTo(page: Page, selector: string, limit = 20) {
  for (let press = 0; press < limit; press++) {
    if (await page.locator(selector).evaluate((element) => element === document.activeElement)) return
    await page.keyboard.press('Tab')
  }
  await expect(page.locator(selector)).toBeFocused()
}

async function repairFixture(page: Page, id: string) {
  await openHarness(page, url)
  const site = reviewed(id)
  const source: Source = { html: site.html, mode: 'fixture' }
  const run = await runEngine(page, source, site.tasks, 'swarm', undefined, await checkTabOrder(page, source))
  return { site, run, source: { ...source, html: run.html } }
}

async function check(page: Page, html: string) {
  const source: Source = { html, mode: 'user' }
  return runEngine(page, source, undefined, 'swarm', undefined, await checkTabOrder(page, source))
}

for (const id of ['outline-reset', 'template-list', 'storage-draft', 'delayed-ui', 'rendered-slots', 'rerender-cart',
  'raf-menu', 'heading-accordion', 'label-upload', 'class-modal', 'confirm-cancel', 'hash-router', 'widgets-mix', 'step-form']) {
  test(`reviewed page ${id} is finished with real keys after repair`, async ({ page }) => {
    const { site, run, source } = await repairFixture(page, id)
    expect(run.remaining).toEqual([])
    for (const task of site.tasks) expect((await replayWithKeys(page, source, task)).steps.filter((step) => !step.pass)).toEqual([])
  })
}

for (const id of ['apg-tabs', 'clean-form', 'click-outside', 'delayed-clean', 'native-date', 'radio-second', 'scroll-terms',
  'self-focus', 'timestamp-clean', 'zh-ids']) {
  test(`accessible page ${id} comes back unchanged and is not reported as failing`, async ({ page }) => {
    await openHarness(page, url)
    const { html, tasks } = reviewed(id)
    const run = await check(page, html)
    expect(run.html).toBe(html)
    expect(run.verificationStatus).toBe('passed')
    for (const task of tasks) expect((await replayWithKeys(page, { html, mode: 'fixture' }, task)).pass).toBe(true)
  })
}

const trapped = (extra: string, script: string) => documentOf(
  `<label>Code<textarea id="code"${extra}></textarea></label><button id="save">Save</button><output id="saved"></output>`)
  .replace('</body>', `<script>const area=document.getElementById('code');${script}
    document.getElementById('save').onclick=()=>{document.getElementById('saved').value='Saved'}</script></body>`)
const indent = `let leaving=false;area.addEventListener('keydown',(event)=>{if(event.key==='Escape')leaving=true;
  else if(event.key==='Tab'&&!leaving){event.preventDefault();area.setRangeText('  ')}});`

test('a repair marker on a page without an exit does not count as an exit', async ({ page }) => {
  await openHarness(page, url)
  const html = trapped(' data-tab-exit="escape" data-access-tab-exit aria-description="Press Escape, then Tab to leave."',
    `area.addEventListener('keydown',(event)=>{if(event.key==='Tab')event.preventDefault()});`)
  const order = await checkTabOrder(page, { html, mode: 'user' })
  expect(order.matches).toBe(false)
  expect(order.stall).toEqual({ selector: '#code' })
})

test('leaving with Escape only counts when the page visibly says so', async ({ page }) => {
  await openHarness(page, url)
  const silent = trapped('', indent)
  const hidden = silent.replace('</label>', '</label><p style="position:absolute;clip-path:inset(50%)">Press Escape, then Tab to leave.</p>')
  const visible = silent.replace('</label>', '</label><p>Press Escape, then Tab to leave.</p>')
  for (const html of [silent, hidden]) {
    const order = await checkTabOrder(page, { html, mode: 'user' })
    expect(order.stall).toEqual({ selector: '#code', undisclosed: true })
  }
  expect((await checkTabOrder(page, { html: visible, mode: 'user' })).matches).toBe(true)
  // The page already has an exit, so the only repair it needs is the missing sentence.
  const run = await check(page, silent)
  expect(run.events.flatMap((event) => event.type === 'developer.proposed' ? [event.data.strategy] : [])).toEqual(['explain-tab-exit'])
  const { alone } = await openExport(page, run.html)
  await expect(alone.getByText('Press Esc, then Tab to leave this field.')).toBeVisible()
  expect((await checkTabOrder(page, { html: run.html, mode: 'user' })).matches).toBe(true)
})

test('the exported editor keeps Tab for indenting, shows its exit and lets go', async ({ page }) => {
  const { run } = await repairFixture(page, 'tab-editor')
  const { alone } = await openExport(page, run.html)
  await expect(alone.getByText('Press Esc, then Tab to leave this field.')).toBeVisible()
  await tabTo(alone, '#code')
  await alone.keyboard.press('Tab')
  await expect(alone.locator('#code')).toHaveValue('  ')
  await alone.keyboard.press('Escape')
  await alone.keyboard.press('Tab')
  await expect(alone.locator('#save')).toBeFocused()
})

test('sorting with the keyboard reaches the order that the page saves', async ({ page }) => {
  const { run } = await repairFixture(page, 'sortable-state')
  const { alone, other } = await openExport(page, run.html)
  await tabTo(alone, '#w-photo')
  await alone.keyboard.press('ArrowUp')
  await tabTo(alone, '#save')
  await alone.keyboard.press('Enter')
  await expect(alone.locator('#saved')).toHaveText('已儲存：攝影社、棋藝社、合唱團')
  expect(other).toEqual([])
})

test('raising contrast keeps the look of the chosen button', async ({ page }) => {
  const { site, run } = await repairFixture(page, 'contrast-choice')
  const chosen = async (html: string) => {
    const { alone } = await openExport(page, html)
    await alone.locator('#t10').click()
    return alone.evaluate(() => ['#t10', '#t9'].map((selector) => {
      const style = getComputedStyle(document.querySelector(selector)!)
      return { background: style.backgroundColor, color: style.color }
    }))
  }
  const [before, after] = [await chosen(site.html), await chosen(run.html)]
  expect(after[0]).toEqual(before[0])
  expect(after[1].background).toBe(before[1].background)
  expect(after[1].color).not.toBe(before[1].color)
})

test('a repaired text field still accepts spaces', async ({ page }) => {
  const { run } = await repairFixture(page, 'combo-space')
  const { alone } = await openExport(page, run.html)
  await tabTo(alone, '#dish')
  await alone.keyboard.type('leek pie')
  await expect(alone.locator('#dish')).toHaveValue('leek pie')
})

test('a repaired hover menu is fully visible while the keyboard is in it', async ({ page }) => {
  await openHarness(page, url)
  const run = await check(page, reviewed('fade-menu').html)
  const { alone } = await openExport(page, run.html)
  await tabTo(alone, '#south-link')
  await expect(alone.locator('#panel')).toHaveCSS('opacity', '1')
  await expect(alone.locator('#panel')).toHaveCSS('visibility', 'visible')
})

test('field names come from the visible text next to them', async ({ page }) => {
  await openHarness(page, url)
  const run = await check(page, reviewed('field-names').html)
  const { alone } = await openExport(page, run.html)
  await expect(alone.getByRole('textbox', { name: '身分證字號' })).toHaveAttribute('id', 'nid')
  await expect(alone.getByRole('textbox', { name: '緊急聯絡人' })).toHaveAttribute('id', 'ec')
})

test('a field without any visible name is left to a person', async ({ page }) => {
  await openHarness(page, url)
  const html = documentOf('<input id="q7" name="txtFld07"><button id="go" onclick="sent.value=\'Sent\'">Send</button><output id="sent"></output>')
  const run = await check(page, html)
  expect(run.html).not.toContain('aria-label')
  expect(run.remaining.map((entry) => entry.id)).toContain('missing-label #q7')
  expect(run.verificationStatus).not.toBe('passed')
})

const works = '<button id="ok" onclick="done.value=\'Done\'">Finish</button><output id="done"></output>'
const blindSpots: [name: string, html: string, code: string][] = [
  ['a script file that the preview leaves out', documentOf(works + '<div class="claim">Claim</div><script src="claim.js"></script>'), 'external-script'],
  ['a script that throws', documentOf(works + '<script>missing.addEventListener("click",()=>{})</script>'), 'script-error'],
  ['a component with its own shadow tree', documentOf(works + `<x-card></x-card><script>customElements.define('x-card',class extends HTMLElement{
    connectedCallback(){this.attachShadow({mode:'open'}).innerHTML='<div>Add</div>'}})</script>`), 'custom-element'],
  ['double click', documentOf(works + '<div id="file">Minutes</div><script>file.addEventListener("dblclick",()=>{done.value="Opened"})</script>'), 'unsupported-event'],
  ['right click', documentOf(works + '<div id="file">Minutes</div><script>file.addEventListener("contextmenu",()=>{done.value="Opened"})</script>'), 'unsupported-event'],
  ['a content policy that blocks added scripts', documentOf('<div id="load">Load</div><output id="done"></output><script nonce="a">load.addEventListener("click",()=>{done.value="Loaded"})</script>',
    `<meta http-equiv="Content-Security-Policy" content="script-src 'nonce-a'">`), 'page-csp'],
]
for (const [name, html, code] of blindSpots) {
  test(`a page with ${name} is never reported as passed`, async ({ page }) => {
    await openHarness(page, url)
    const run = await check(page, html)
    expect(run.manualChecks.map((entry) => entry.code)).toContain(code)
    expect(run.verificationStatus).toBe('needs-manual-confirmation')
  })
}

test('a scripted page without anything to replay is not verified', async ({ page }) => {
  await openHarness(page, url)
  const run = await check(page, documentOf('<p id="clock"></p><script>clock.textContent="Open today"</script>'))
  expect(run.tasks).toEqual([])
  expect(run.verificationStatus).toBe('not-verified')
})

test('running out of time lists what was not handled', async ({ page }) => {
  await openHarness(page, url)
  const site = reviewed('widgets-mix')
  const source: Source = { html: site.html, mode: 'fixture' }
  await expect(runEngine(page, source, site.tasks, 'swarm', undefined, undefined, 1)).rejects.toThrow('time budget')
  // How far a budget reaches depends on the machine, so grow it until the first findings are in.
  let run: Awaited<ReturnType<typeof runEngine>> | undefined
  for (let budget = 500; !run?.remaining.length && budget < 20_000; budget *= 1.5) {
    run = await runEngine(page, source, site.tasks, 'swarm', undefined, undefined, Math.round(budget)).catch(() => undefined)
    if (run?.stopped) expect(run.verificationStatus).toBe('needs-manual-confirmation')
  }
  if (!run) throw new Error('No run got past its first scan.')
  expect(run.stopped?.reason).toBe('time-budget')
  expect(run.stopped?.unprocessed.length).toBeGreaterThan(0)
  expect(run.remaining.map((entry) => entry.id)).toEqual(expect.arrayContaining(run.stopped!.unprocessed))
})

test('key presses are counted before and after', async ({ page }) => {
  const { run } = await repairFixture(page, 'delayed-clean')
  for (const note of run.effort ?? []) {
    expect(note.before?.keys).toBeGreaterThan(0)
    expect(note.after?.keys).toBe(note.before?.keys)
    expect(note.notice).toBeUndefined()
  }
  expect(run.effort).toHaveLength(1)
})
