import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Outcome } from '../src/engine/contracts'
import { openHarness, replayWithKeys, runEngine } from '../cli/browser'

const head = '<style>.window { display: none; position: fixed; inset: 0; background: #0008 } .window.on { display: block } .box { background: #fff; margin: 60px auto; width: 280px; padding: 20px }</style>'
const wrap = (body: string) => '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Form test</title>' + head + '</head><body><main><h1>Form test</h1>' + body + '</main></body></html>'
const dialog = (inner = '') => '<div class="window" id="done"><div class="box"><span id="x">×</span><p>Thanks</p>' + inner + '</div></div>'
const close = "x.onclick = () => done.classList.remove('on');"
const found = (run: Outcome) => run.events.flatMap((event) => event.type === 'explorer.completed' ? event.data.barriers.map(({ id }) => id)
  : event.type === 'board.changed' && event.data.discovered ? [event.data.discovered.id] : [])

/** Each window opens only after the page got sensible answers. */
const pages = {
  'a custom list, a name and a made-up button': '<div id="size" style="cursor: pointer">Choose</div><div id="options" hidden><div class="option">2 people</div><div class="option">4 people</div></div><p><label>Name <input id="name"></label></p><div id="book">Book</div><p id="note"></p>'
    + dialog() + "<script>let people = ''; size.onclick = () => { options.hidden = !options.hidden }; for (const option of document.querySelectorAll('.option')) option.onclick = () => { people = option.textContent; size.textContent = people; options.hidden = true };"
    + "book.onclick = () => { if (!people || !document.getElementById('name').value) { note.textContent = 'Please choose a size and type a name.'; return } done.classList.add('on') };" + close + '</script>',
  'a form whose fields want an email, a phone number, a number and a day': '<form id="f"><label>Email <input id="email" type="email" required></label><label>Phone <input id="phone" type="tel" pattern="09\\d{8}"></label><label>How many <input id="many" type="number" min="2" max="9" required></label>'
    + '<label>Day <input id="day" type="date" min="2027-01-02" required></label><label>Size <select id="size"><option value="">Pick</option><option value="s">Small</option></select></label><button>Send</button></form><p id="note"></p>' + dialog()
    + "<script>f.onsubmit = (event) => { event.preventDefault(); if (!/^09\\d{8}$/.test(phone.value) || !size.value) { note.textContent = 'Fill in every field.'; return } done.classList.add('on') };" + close + '</script>',
  'a button that says nothing while a field is empty': '<label>Name <input id="who"></label><div id="join" style="cursor: pointer">Join</div>' + dialog() + "<script>join.onclick = () => { if (who.value) done.classList.add('on') };" + close + '</script>',
}
for (const [name, body] of Object.entries(pages)) {
  test('a window behind a form is found and repaired: ' + name, async ({ page }, info) => {
    test.setTimeout(120_000)
    await openHarness(page, '/cli/harness.html')
    const run = await runEngine(page, { mode: 'user', html: wrap(body) }, undefined, 'swarm')
    expect(found(run)).toContain('unreachable-control #x')
    expect([run.verificationStatus, run.remaining, run.manualChecks]).toEqual(['passed', [], []])
    // The recorded steps lead to the window again, with real keys too.
    const task = run.tasks.find((entry) => entry.steps.at(-1)?.selector === '#x')!
    expect(task.steps.length).toBeGreaterThan(2)
    const real = await replayWithKeys(page, { mode: 'user', html: run.html }, task)
    expect(real.pass, JSON.stringify(real.steps)).toBe(true)
    const path = info.outputPath('repaired.html')
    await writeFile(path, run.html)
    const file = await page.context().newPage()
    await file.goto(pathToFileURL(path).href)
    await file.locator('#done').evaluate((element) => element.classList.add('on'))
    await file.locator('#x').focus()
    await file.keyboard.press('Enter')
    await expect(file.locator('#done')).not.toHaveClass(/on/)
  })
}

test('a window with a real close button keeps its mouse-only cross as it is', async ({ page }) => {
  await openHarness(page, '/cli/harness.html')
  const body = '<label>Name <input id="who"></label><button id="join">Join</button>' + dialog('<button id="ok">Close</button>')
    + "<script>join.onclick = () => { if (who.value) done.classList.add('on') }; ok.onclick = () => done.classList.remove('on');" + close + '</script>'
  const run = await runEngine(page, { mode: 'user', html: wrap(body) }, undefined, 'swarm')
  expect(run.tasks.map((task) => task.steps.at(-1)?.selector)).toContain('#ok')
  expect([found(run), run.diff, run.verificationStatus]).toEqual([[], '', 'passed'])
})

test('a cross that does something else than the close button is still repaired', async ({ page }) => {
  await openHarness(page, '/cli/harness.html')
  const body = '<label>Name <input id="who"></label><button id="join">Join</button><p id="note" role="status"></p>' + dialog('<button id="ok">Confirm</button>')
    + "<script>join.onclick = () => { if (who.value) done.classList.add('on') }; ok.onclick = () => { note.textContent = 'Confirmed'; done.classList.remove('on') };" + close + '</script>'
  const run = await runEngine(page, { mode: 'user', html: wrap(body) }, undefined, 'swarm')
  expect(found(run)).toEqual(['unreachable-control #x'])
  expect(run.verificationStatus).toBe('passed')
})

test('a search box in the header is not filled in for buttons in the text', async ({ page }) => {
  await openHarness(page, '/cli/harness.html')
  const html = wrap('<button id="show">Show times</button><p id="out" role="status"></p><script>show.onclick = () => { out.textContent = \'Nine to five\' }</script>')
    .replace('<body>', '<body><header><label>Search <input id="search"></label></header>')
  const run = await runEngine(page, { mode: 'user', html }, undefined, 'swarm')
  expect(run.tasks.map((task) => task.steps.map((step) => step.selector))).toEqual([['#search'], ['#show']])
})
