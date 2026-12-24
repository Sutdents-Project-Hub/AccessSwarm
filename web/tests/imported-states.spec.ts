import { expect, test } from '@playwright/test'
import { checkTabOrder, openHarness, replayWithKeys, runEngine } from '../cli/browser'
import type { Source, Task } from '../src/engine/contracts'

const url = '/cli/harness.html'
const source = (body: string, css = ''): Source => ({
  mode: 'user',
  html: '<!doctype html><html lang="en"><head><title>Workshop</title><style>' + css
    + '</style></head><body><main><h1>Workshop</h1>' + body + '</main></body></html>',
})

test('delegated tabs and individual stars retain their keyboard effects', async ({ page }) => {
  test.setTimeout(60_000)
  await openHarness(page, url)
  const imported = source(`
    <div id="topics"><span id="agenda" data-pick="morning">Agenda</span>
    <span id="crew" data-pick="hosts">Hosts</span></div>
    <section id="morning">First talk at ten.</section><section id="hosts" hidden>Meet the volunteers.</section>
    <p>Vote: <span id="vote">None</span></p><i id="star" aria-label="One star">★</i>
    <script>
      topics.addEventListener('click', event => {
        const pick = event.target.closest('[data-pick]');
        if (!pick) return;
        for (const panel of [morning, hosts]) panel.hidden = panel.id !== pick.dataset.pick;
      });
      star.onclick = () => { setTimeout(() => { vote.textContent = 'One'; }, 20); };
    </script>
  `)
  const run = await runEngine(page, imported, undefined, 'swarm')
  for (const [selector, output, text] of [['#crew', '#hosts', 'Meet the volunteers.'], ['#star', '#vote', 'One']]) {
    const task = run.tasks.find((candidate) => candidate.steps.at(-1)?.selector === selector)!
    expect(task).toBeDefined()
    expect((await replayWithKeys(page, { ...imported, html: run.html }, task)).pass).toBe(true)
    await expect(page.frameLocator('#preview iframe').locator(output)).toHaveText(text)
  }
  expect(run.remaining.filter((barrier) => ['#topics', '#crew', '#star'].includes(barrier.selector))).toEqual([])
})

test('ordinary forms and links produce intents without leaving the frame', async ({ page }) => {
  await openHarness(page, url)
  const external: string[] = []
  await page.route('https://outside.invalid/**', (route) => { external.push(route.request().url()); return route.abort() })
  const imported = source(`
    <nav aria-label="Contact links"><a id="skip" href="#contact">Contact form</a>
    <a id="info" href="https://outside.invalid/info">More information</a></nav>
    <form id="contact"><label>Your email <input id="email" type="email" required></label>
    <label>Notes <textarea id="notes"></textarea></label><label><input id="copy" type="checkbox">Keep a copy</label>
    <button id="send">Submit contact</button></form>
    <details><summary id="hours">Hours</summary>Eight to four.</details>
  `)
  const run = await runEngine(page, imported, undefined, 'swarm')
  expect(run.remaining).toEqual([])
  expect(run.diff).toBe('')
  const tasks = run.tasks.filter((task) => ['#skip', '#info', '#send', '#hours'].includes(task.steps.at(-1)!.selector))
  expect(tasks).toHaveLength(4)
  for (const task of tasks) expect((await replayWithKeys(page, imported, task)).pass).toBe(true)
  const invalidTask: Task = {
    id: 'invalid-form', goal: 'Validate without entering an email',
    steps: [{ selector: '#send', action: 'enter', success: { kind: 'submitted', selector: '#contact' } }],
    success: { kind: 'submitted', selector: '#contact' },
  }
  expect((await replayWithKeys(page, imported, invalidTask)).pass).toBe(true)
  expect(await page.frameLocator('#preview iframe').locator('#email').evaluate((el) => (el as HTMLInputElement).validity.valueMissing)).toBe(true)
  expect(external).toEqual([])
})

test('newly visible dialog controls replay their opener and hover menus work with Tab', async ({ page }) => {
  await openHarness(page, url)
  const imported = source(`
    <div id="shelf">Browse publications<ul id="topics"><li><a id="papers" href="#results">Papers</a></li></ul></div>
    <button id="apply">Apply</button>
    <div id="enrol" role="dialog" aria-label="Application" hidden><label>Your name <input id="visitor"></label><div id="dismiss">Dismiss</div></div>
    <section id="results"><h2>Papers</h2></section>
    <script>
      apply.onclick = () => { enrol.hidden = false; visitor.focus(); };
      dismiss.addEventListener('mousedown', () => { enrol.hidden = true; apply.focus(); });
    </script>
  `, '#topics{display:none} #shelf:hover #topics{display:block} a:focus{outline:none}')
  const run = await runEngine(page, imported, undefined, 'swarm')
  const explorations = run.beforeInspection.exploredStates ?? []
  expect(explorations).toContainEqual(expect.objectContaining({ path: ['#apply'], revealed: expect.arrayContaining(['#dismiss']) }))
  expect(run.diff).toContain('#shelf:focus-within #topics')
  const original = run.events.find((event) => event.type === 'explorer.completed')
  expect(original?.data.barriers).toContainEqual(expect.objectContaining({ selector: '#dismiss', description: 'Dismiss in dialog "Application"' }))
  expect(original?.data.barriers).toContainEqual(expect.objectContaining({ selector: '#shelf', kind: 'hover-menu' }))
  expect(run.remaining).toEqual([])
  const task = run.tasks.find((candidate) => candidate.steps.at(-1)?.selector === '#dismiss')!
  expect(task.steps.map((step) => step.selector)).toEqual(['#apply', '#dismiss'])
  const repaired = { ...imported, html: run.html }
  expect((await replayWithKeys(page, repaired, task)).pass).toBe(true)
  await expect(page.frameLocator('#preview iframe').locator('#enrol')).toBeHidden()
  expect((await checkTabOrder(page, repaired)).matches).toBe(true)
  await page.evaluate((value) => window.accessSwarmHarness.mount(value), repaired)
  await page.locator('#start').focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  const link = page.frameLocator('#preview iframe').locator('#papers')
  await expect(link).toBeFocused()
  expect(await link.evaluate((element) => getComputedStyle(element).outlineStyle)).not.toBe('none')
})

test('page scripts read the address a link was written with, and the browser still stays', async ({ page }) => {
  await openHarness(page, url)
  await page.route('https://outside.invalid/**', (route) => route.abort())
  const imported = source(`
    <nav><a href="/menu.html?day=2#soup">Menu</a> <a href="https://outside.invalid/visit">Visit</a> <a href="#top">Top</a> <a id="changed" href="/old">Changed</a></nav>
    <div id="order">Order</div><p id="view"></p>
    <script>
      changed.setAttribute('href', '#new');
      document.addEventListener('click', event => {
        const link = event.target.closest('a[href]');
        if (!link || link.getAttribute('href').startsWith('#') || event.defaultPrevented) return;
        event.preventDefault();
        view.textContent = link.getAttribute('href') + ' ' + link.pathname + ' ' + link.search + ' ' + link.hash;
      });
      order.onclick = () => { view.textContent = [...document.querySelectorAll('a')].map(link => link.getAttribute('href')).join(' '); };
    </script>
  `)
  const run = await runEngine(page, imported, undefined, 'swarm')
  expect(run.navigation).toEqual([])
  const seen = async (selector: string, text: string) => {
    const success = { kind: 'text' as const, selector: '#view', includes: text }
    const result = await replayWithKeys(page, { ...imported, html: run.html }, { id: 'read', goal: 'Read', steps: [{ selector, action: 'enter', success }], success })
    expect(result.pass, text).toBe(true)
  }
  await seen('nav a:nth-of-type(1)', '/menu.html?day=2#soup /menu.html ?day=2 #soup')
  await seen('nav a:nth-of-type(2)', 'https://outside.invalid/visit /visit')
  await seen('#order', '/menu.html?day=2#soup https://outside.invalid/visit #top #new')
})

test('a navigation interruption names the control and leaves later checks available', async ({ page }) => {
  await openHarness(page, url)
  await page.route('https://outside.invalid/**', (route) => route.abort())
  const imported = source(`
    <button id="leave" onclick="Reflect.get(location, 'replace').call(location, 'https://outside.invalid/page')">Leave preview</button>
    <button id="planned" onclick="location.href='https://outside.invalid/planned'">Plan route</button>
    <button id="stay" onclick="document.getElementById('message').textContent='Still here'">Stay here</button>
    <p id="message"></p>
  `)
  const run = await runEngine(page, imported, undefined, 'swarm')
  expect(run.navigation).toContainEqual({ selector: '#leave', description: 'Leave preview' })
  const planned = run.tasks.find((candidate) => candidate.steps[0].selector === '#planned')!
  expect(planned.success).toMatchObject({ kind: 'effect', effects: ['navigation:https://outside.invalid/planned'] })
  expect((await replayWithKeys(page, imported, planned)).pass).toBe(true)
  const task = run.tasks.find((candidate) => candidate.steps[0].selector === '#stay')!
  expect((await replayWithKeys(page, imported, task)).pass).toBe(true)
})

test('a link that redraws the page around itself counts as working, and a whole card is one control', async ({ page }) => {
  test.setTimeout(60_000)
  await openHarness(page, url)
  const imported = source(`<div id="app"></div><p id="note" role="status"></p><script>
    const views = {
      '/': '<p><a id="shows" href="/shows">See the shows</a></p><form id="ask"><button id="send">Ask</button></form>',
      '/shows': ['Boats', 'Maps'].map((name) => '<div class="card" data-id="' + name + '"><h2>' + name + '</h2><p>Seats left</p></div>').join(''),
    };
    const go = (path) => { app.innerHTML = views[path]; };
    document.addEventListener('click', (event) => {
      const link = event.target.closest('a[href]');
      if (link) { event.preventDefault(); go(link.getAttribute('href')); }
      const card = event.target.closest('[data-id]');
      if (card) note.textContent = 'You chose ' + card.dataset.id;
    });
    document.addEventListener('submit', (event) => { event.preventDefault(); app.innerHTML = '<p>Thank you</p>'; });
    go('/');
  </script>`, '.card { cursor: pointer; padding: 8px }')
  const run = await runEngine(page, imported, undefined, 'swarm')
  expect(run.remaining).toEqual([])
  const found = run.events.flatMap((event) => event.type === 'explorer.completed' ? event.data.barriers : [])
  expect(found.map(({ kind, description }) => [kind, description])).toEqual([
    ['unreachable-control', 'Boats Seats left'], ['unreachable-control', 'Maps Seats left']])
  for (const selector of ['#shows', '#send']) {
    const task = run.tasks.find((candidate) => candidate.steps.at(-1)?.selector === selector)!
    expect((await replayWithKeys(page, imported, task)).pass).toBe(true)
  }
})
