import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openHarness, replayWithKeys, runEngine } from '../cli/browser'
import type { Source, Task } from '../src/engine/contracts'

const url = 'http://127.0.0.1:5181/cli/harness.html'
const imported = (html: string, landmark = true): Source => ({
  mode: 'user',
  html: '<!doctype html><html lang="en"><head><title>Local services</title></head><body>'
    + (landmark ? '<main>' : '<div>') + '<h1>Local services</h1>' + html + (landmark ? '</main>' : '</div>')
    + '</body></html>',
})

async function verifyControls(page: Page, source: Source, ids: string[]) {
  await openHarness(page, url)
  const run = await runEngine(page, source, undefined, 'swarm')
  for (const selector of ids) {
    const task = run.tasks.find((entry) => entry.steps.at(-1)?.selector === selector)
    expect(task, 'Expected a task for ' + selector).toBeDefined()
    expect((await replayWithKeys(page, { ...source, html: run.html }, task!)).pass).toBe(true)
  }
  return run
}

test('a lane card with a line break works in the full booking workflow', async ({ page }) => {
  test.setTimeout(65_000)
  const source = imported(`
    <div id="offers">
      <div class="option" id="first" data-number="1">Lane 1<br>Quiet</div>
      <div class="option" id="second" data-number="2">Lane 2<br>Steady</div>
      <div class="option" id="third" data-number="3">Lane 3<br>Fast</div>
    </div>
    <button id="slot">8:00</button><button id="reserve">Book lane</button><p id="receipt" role="status"></p>
    <script>
      let lane, time;
      offers.onclick = (event) => {
        const card = event.target.closest('.option');
        if (!card) return;
        lane = card.dataset.number;
        for (const option of offers.children) option.classList.toggle('chosen', option === card);
      };
      slot.addEventListener('click', () => { time = '8:00'; slot.classList.add('chosen'); });
      reserve.onclick = () => { receipt.textContent = lane && time ? 'Lane ' + lane + ' is yours at ' + time + '.' : 'Choose a lane and time.'; };
    </script>
  `)
  await openHarness(page, url)
  const run = await runEngine(page, source, undefined, 'swarm')
  expect(run.events.find((event) => event.type === 'explorer.completed')?.data.barriers.map((item) => item.selector))
    .toEqual(expect.arrayContaining(['#first', '#second', '#third']))
  expect(run.manualChecks).toEqual([])
  expect(run.remaining).toEqual([])
  const chosenLane = run.tasks.find((task) => task.steps.at(-1)?.selector === '#second')?.steps.at(-1)
  const chosenTime = run.tasks.find((task) => task.steps.at(-1)?.selector === '#slot')?.steps.at(-1)
  if (!chosenLane || !chosenTime) throw new Error('The lane and time must produce independent tasks.')
  const success = { kind: 'text', selector: '#receipt', includes: 'Lane 2 is yours at 8:00.' } as const
  const task: Task = {
    id: 'reserve-lane', goal: 'Book the second lane at 8:00',
    steps: [chosenLane, chosenTime, { selector: '#reserve', action: 'enter', success }], success,
  }
  expect((await replayWithKeys(page, { ...source, html: run.html }, task)).pass).toBe(true)
  await expect(page.frameLocator('#preview iframe').locator('#receipt')).toHaveText('Lane 2 is yours at 8:00.')
})

test('a landmark-free newspaper can repair both category choices without adding region findings', async ({ page }) => {
  const run = await verifyControls(page, imported(`
    <div id="filters"><span id="local">Local reporting</span> <span id="world">World reporting</span></div>
    <p id="result"></p>
    <script>
      document.querySelectorAll('#filters span').forEach(filter => {
        filter.addEventListener('mouseup', () => { result.textContent = filter.textContent; });
      });
    </script>
  `, false), ['#local', '#world'])
  expect(run.remaining.some((barrier) => ['#local', '#world'].includes(barrier.selector) && barrier.kind !== 'axe')).toBe(false)
  expect(run.events.some((event) => event.type === 'reviewer.decided'
    && event.data.patchId.startsWith('unreachable-control #local/') && event.data.pass)).toBe(true)
  expect(run.verificationStatus).toBe('failed')
  expect(run.remaining.some((barrier) => barrier.kind === 'axe')).toBe(true)
})

test('a library table using selector-based delegation tests the individual rows', async ({ page }) => {
  const run = await verifyControls(page, imported(`
    <table aria-label="Hold list"><thead><tr><th>Book</th><th>Branch</th></tr></thead>
    <tbody id="shelf"><tr id="atlas" data-title="Atlas"><td>Atlas</td><td>North</td></tr>
      <tr id="poems" data-title="Selected Poems"><td>Selected Poems</td><td>South</td></tr></tbody></table>
    <output id="selection"></output>
    <script>
      function on(container, type, selector, handler) {
        container.addEventListener(type, function (event) {
          const target = event.target.closest(selector);
          if (target && this.contains(target)) handler.call(target);
        });
      }
      on(shelf, 'click', 'tr[data-title]', function () { selection.value = this.dataset.title; });
    </script>
  `), ['#atlas', '#poems'])
  expect(run.manualChecks.map((item) => item.selector)).not.toContain('#shelf')
  expect(run.remaining).toEqual([])
})

test('a pointerdown gallery card and its nested native button retain separate outcomes', async ({ page }) => {
  const run = await verifyControls(page, imported(`
    <article id="poster"><h2>Print archive</h2><p>Open the current edition.</p><button id="bookmark">Bookmark</button></article>
    <output id="gallery"></output><output id="saved"></output>
    <script>
      poster.addEventListener('pointerdown', event => {
        if (!event.target.closest('button')) gallery.value = 'Opened edition';
      });
      bookmark.onclick = () => { saved.value = 'Bookmarked'; };
    </script>
  `), ['#poster', '#bookmark'])
  await expect(page.frameLocator('#preview iframe').locator('#saved')).toHaveText('Bookmarked')
  await expect(page.frameLocator('#preview iframe').locator('#gallery')).toHaveText('')
  expect(run.remaining).toEqual([])
})

test('a data-href row and an interrupted listing stay in the manual-confirmation report', async ({ page }) => {
  await page.route('https://outside.invalid/**', (route) => route.abort())
  const source = imported(`
    <table aria-label="Entries"><thead><tr><th>Job</th></tr></thead><tbody>
      <tr id="draft" data-href="/draft"><td>Draft</td></tr>
    </tbody></table>
    <button id="leave" onclick="Reflect.get(location,'replace').call(location,'https://outside.invalid/list')">Leave</button>
    <button id="show" onclick="result.textContent='Showing jobs'">Show jobs</button><p id="result"></p>
  `)
  const result = await verifyControls(page, source, ['#show'])
  expect(result.remaining).toEqual([])
  expect(result.verificationStatus).toBe('needs-manual-confirmation')
  expect(result.manualChecks).toEqual(expect.arrayContaining([
    expect.objectContaining({ selector: '#draft', reason: 'no-observed-effect' }),
    expect.objectContaining({ selector: '#leave', reason: 'interrupted' }),
  ]))
  const scanned = await runEngine(page, source, undefined, 'scanner')
  expect(scanned.verificationStatus).toBe('needs-manual-confirmation')
  expect(scanned.manualChecks).toEqual(expect.arrayContaining([
    expect.objectContaining({ selector: '#draft', reason: 'no-observed-effect' }),
  ]))
})
