import { expect, test } from '@playwright/test'
import { openHarness, replayWithKeys, runEngine } from '../cli/browser'
import type { Source, Task } from '../src/engine/contracts'

const wrap = (body: string, css = ''): Source => ({
  mode: 'user',
  html: '<!doctype html><html lang="en"><head><title>Tea house</title><style>' + css + '</style></head><body>' + body + '</body></html>',
})

test.beforeEach(({ page }) => openHarness(page, '/cli/harness.html'))

test('buttons and a file field that the page took out of the Tab order get their place back', async ({ page }) => {
  test.setTimeout(60_000)
  const run = await runEngine(page, wrap(`<main><h1>Tea house</h1>
    <button id="more" aria-haspopup="menu" aria-expanded="false">More</button>
    <div id="menu" role="menu" aria-label="More" hidden><button id="print" role="menuitem" tabindex="-1">Print</button>
      <button id="copy" role="menuitem" tabindex="-1">Copy</button></div>
    <label for="file">Menu card</label><input id="file" type="file" tabindex="-1"><p id="note" role="status"></p></main>
    <script>
      const [more, menu, note] = ['more', 'menu', 'note'].map((id) => document.getElementById(id))
      const show = (open) => { menu.hidden = !open; more.setAttribute('aria-expanded', open) }
      more.onclick = () => show(menu.hidden)
      menu.onclick = (event) => { const item = event.target.closest('button'); if (item) { note.textContent = item.textContent + ' done'; show(false) } }
      document.getElementById('file').onchange = (event) => { note.textContent = event.target.files[0].name }
    </script>`), undefined, 'swarm')
  expect(run.remaining).toEqual([])
  expect(run.manualChecks).toEqual([])
  for (const id of ['print', 'copy', 'file']) expect(run.html).toMatch(new RegExp('id="' + id + '"[^>]* tabindex="0"'))
  // The browser presses these on its own, so no script is needed.
  expect(run.html.match(/<script/g)).toHaveLength(1)
  for (const task of run.tasks) expect((await replayWithKeys(page, { mode: 'user', html: run.html }, task)).pass).toBe(true)
})

test('a scrolling table far down the page has nothing to press', async ({ page }) => {
  const source = wrap(`<main><h1>Tea house</h1><button id="more">More</button><p id="note" hidden>Open until nine</p><div style="height:1500px"></div>
    <div id="table" tabindex="0" role="region" aria-label="Prices" style="overflow:auto;height:80px"><div style="height:400px">Oolong</div></div></main>
    <script>
      const note = document.getElementById('note')
      document.getElementById('more').onclick = () => { note.hidden = false }
      document.addEventListener('click', (event) => { if (event.target.id !== 'more') note.hidden = true })
    </script>`)
  const run = await runEngine(page, source, undefined, 'swarm')
  expect(run.remaining).toEqual([])
  expect(run.html).toBe(source.html)
  expect(run.tasks.map(({ goal }) => goal)).toEqual(['Use More'])
})

test('a menu that closes behind the pointer is not a result of the next control', async ({ page }) => {
  test.setTimeout(60_000)
  const run = await runEngine(page, wrap(`<header id="bar"><button id="tools" aria-expanded="false">Tools</button>
      <div id="tray"><button id="terms">Read the terms</button></div></header><main><h1>Tea house</h1><p id="note" role="status">Not read yet</p></main>
    <dialog id="sheet" aria-label="Terms"><textarea id="text" aria-label="House rules" readonly autofocus>One pot for each guest.</textarea><button id="close">Close</button></dialog>
    <script>
      const [bar, tools, sheet, note] = ['bar', 'tools', 'sheet', 'note'].map((id) => document.getElementById(id))
      const expand = (open) => { bar.classList.toggle('open', open); tools.setAttribute('aria-expanded', open) }
      bar.onmouseenter = () => expand(true)
      bar.onmouseleave = () => expand(false)
      document.getElementById('terms').onclick = () => sheet.showModal()
      document.getElementById('close').onclick = () => { sheet.close(); note.textContent = 'Terms read' }
    </script>`, '#tray { display: none } .open #tray { display: block }'), undefined, 'swarm')
  expect(run.remaining).toEqual([])
  expect(run.manualChecks.filter(({ code }) => code !== 'candidate-limit')).toEqual([])
  const found = run.events.flatMap((event) => event.type === 'explorer.completed' ? event.data.barriers : [])
  expect(found.map(({ id }) => id)).toEqual(['hover-menu #tools'])
})

test('a dialog that swallows Escape is a barrier, although no mouse action stands for that key', async ({ page }) => {
  const source: Source = { ...wrap(`<main><h1>Tea house</h1><button id="open">Terms</button><p id="note" role="status">Not read yet</p></main>
    <dialog id="sheet" aria-label="Terms"><textarea id="text" aria-label="House rules" readonly autofocus>One pot for each guest.</textarea><button id="close">Close</button></dialog>
    <script>
      const sheet = document.getElementById('sheet')
      document.getElementById('open').onclick = () => sheet.showModal()
      document.getElementById('close').onclick = () => sheet.close()
      sheet.onclose = () => { document.getElementById('note').textContent = 'Terms read' }
      sheet.onkeydown = (event) => { if (event.key === 'Escape') event.preventDefault() }
    </script>`), mode: 'fixture' }
  const read = { kind: 'text', selector: '#note', includes: 'Terms read' } as const
  const task: Task = { id: 'read-terms', goal: 'Read the terms and go back.', success: read, steps: [
    { selector: '#open', action: 'enter', success: { kind: 'focus', selector: '#text' } }, { selector: '#text', action: 'escape', success: read }] }
  const run = await runEngine(page, source, [task], 'swarm')
  expect(run.remaining).toEqual([])
  expect(run.manualChecks).toEqual([])
  expect((await replayWithKeys(page, { ...source, html: run.html }, task)).pass).toBe(true)
})
