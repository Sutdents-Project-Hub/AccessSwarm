import { expect, test } from '@playwright/test'
import { checkTabOrder, openHarness, replayWithKeys, runEngine } from '../cli/browser'
import type { Source, Task } from '../src/engine/contracts'

const url = 'http://127.0.0.1:5181/cli/harness.html'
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
