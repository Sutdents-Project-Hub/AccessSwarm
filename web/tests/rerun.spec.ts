import { readFileSync, readdirSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { checkTabOrder, openHarness, runEngine } from '../cli/browser'
import { siteSchema } from '../src/engine/contracts'
import type { ManualCheck, Outcome } from '../src/engine/contracts'
import { developmentSites } from '../src/sites'

/*
 * People check the page they downloaded once more. That second check must have nothing to add.
 * It runs on every development page as if a visitor had brought it, so no task is given.
 */
const wrap = (body: string, script: string) => '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Second check</title></head><body><main><h1>Second check</h1>' + body + '</main><script>' + script + '</script></body></html>'
const lines = Array.from({ length: 60 }, (_, index) => '<p>Line ' + index + ' <span>note</span></p>').join('')
const own = {
  'a menu that listens on behalf of its items': wrap('<div id="pick">Pick a cake</div><div id="cakes" hidden><div class="cake">Lemon</div><div class="cake">Carrot</div></div><p id="order" role="status"></p>',
    "pick.addEventListener('click', () => { cakes.hidden = !cakes.hidden }); cakes.addEventListener('click', (event) => { if (!event.target.matches('.cake')) return; order.textContent = event.target.textContent + ' cake is yours.'; cakes.hidden = true })"),
  'a long page with an editor that keeps the Tab key': wrap('<label>Code <textarea id="code"></textarea></label><button id="go">Run</button><p id="out" role="status"></p>' + lines,
    "code.onkeydown = (event) => { if (event.key === 'Tab') { event.preventDefault(); code.value += '  ' } }; go.onclick = () => { out.textContent = 'Ran' }"),
  'a window that opens after a form': wrap('<label>Name <input id="who"></label><div id="join">Join</div><div id="done" style="position: fixed; inset: 40px; background: #fff" hidden><span id="x">×</span><p>Thanks</p></div>',
    "join.onclick = () => { if (who.value) done.hidden = false }; x.onclick = () => { done.hidden = true }"),
  'a button that knows one key': wrap('<div id="a" tabindex="0" role="button">Lamp</div><output id="out">off</output>',
    "a.onclick = () => { out.value = out.value === 'off' ? 'on' : 'off' }; a.onkeydown = (event) => { if (event.key === 'Enter') a.click() }"),
  'a picture without a text and a dial for the wheel': wrap('<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="80" height="60"><button id="go">Go</button><p id="dial">5</p>',
    "go.onclick = () => { go.textContent = 'Gone' }; dial.onwheel = () => { dial.textContent = Number(dial.textContent) + 1 }"),
}
const review = readdirSync('bench/review').filter((name) => name.endsWith('.json')).sort()
  .map((name) => siteSchema.parse(JSON.parse(readFileSync('bench/review/' + name, 'utf8'))))
const pages = [...Object.entries(own), ...[...developmentSites, ...review].map(({ id, html }) => [id, html] as const)]

const name = ({ code, reason, selector, description }: ManualCheck) => [code ?? reason, selector, description].join(' ')
const barriers = (run: Outcome) => run.events.flatMap((event) => event.type === 'explorer.completed' ? event.data.barriers.map(({ id }) => id)
  : event.type === 'board.changed' && event.data.discovered ? [event.data.discovered.id] : [])

for (const [title, html] of pages) {
  test('a second check adds nothing: ' + title, async ({ page }) => {
    test.setTimeout(90_000)
    await openHarness(page, '/cli/harness.html')
    const check = async (html: string) => {
      const source = { mode: 'user', html } as const
      return runEngine(page, source, undefined, 'swarm', undefined, await checkTabOrder(page, source))
    }
    const first = await check(html)
    const second = await check(first.html)
    expect(second.diff).toBe('')
    const left = first.remaining.map(({ id }) => id)
    expect(barriers(second).filter((id) => !left.includes(id))).toEqual([])
    const open = first.manualChecks.map(name)
    expect(second.manualChecks.map(name).filter((check) => !open.includes(check))).toEqual([])
    expect(second.manualChecks.length).toBeLessThanOrEqual(open.length)
    expect(second.verificationStatus).toBe(first.verificationStatus)
  })
}

test('a page that works and listens on behalf of its buttons has nothing open', async ({ page }) => {
  await openHarness(page, '/cli/harness.html')
  const html = wrap('<div id="list"><p>Choose a club</p><button data-club="Chess">Chess</button><button data-club="Film">Film</button></div><ul id="menu"><li><a href="#rules">Rules</a></li></ul><p id="out" role="status"></p><h2 id="rules">Rules</h2>',
    "list.addEventListener('click', (event) => { const button = event.target.closest('[data-club]'); if (button) out.textContent = button.dataset.club + ' it is.' }); menu.addEventListener('click', (event) => { if (event.target.matches('a')) out.textContent = 'Rules opened.' })")
  const run = await runEngine(page, { mode: 'user', html }, undefined, 'swarm')
  expect([run.verificationStatus, run.manualChecks, run.diff]).toEqual(['passed', [], ''])
})
