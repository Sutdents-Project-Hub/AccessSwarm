import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Page, TestInfo } from '@playwright/test'
import { openHarness, runEngine } from '../cli/browser'
import type { Source, Task } from '../src/engine/contracts'

const url = '/cli/harness.html'
const wrap = (body: string) => '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>Key test</title></head><body><main><h1>Key test</h1>' + body + '</main></body></html>'
/** `act()` counts, and the toggle page shows on or off. Two presses in one would show 2, or off. */
const counter = (attributes: string, script = '', tag = 'div') => '<' + tag + ' id="a" ' + attributes + '>Add one</' + tag + '><output id="out">0</output>'
  + "<script>const a = document.getElementById('a'), out = document.getElementById('out'); const act = () => { out.value = Number(out.value) + 1 };" + script + '</script>'
const toggle = (attributes: string, script: string) => '<div id="a" ' + attributes + '>Lamp</div><output id="out">off</output>'
  + "<script>const a = document.getElementById('a'), out = document.getElementById('out'); a.onclick = () => { out.value = out.value === 'off' ? 'on' : 'off' };" + script + '</script>'
const rows = (key: string, more = '') => '<div id="list"></div><output id="out">0</output><script>const out = document.getElementById(\'out\');'
  + "for (const n of [1, 2]) { const row = document.createElement('div'); row.className = 'row'; row.textContent = 'Row ' + n;" + more
  + "row.onclick = () => { out.value = Number(out.value) + 1 }; row.onkeydown = (event) => { if (event.key === '" + key + "') row.click() }; document.getElementById('list').append(row) }</script>"
const button = 'tabindex="0" role="button"'
const delegated = (test: string, more = '') => "document.addEventListener('click', (event) => { if (event.target.closest('[data-go]')) act() });"
  + "document.addEventListener('keydown', (event) => { if (" + test + " && event.target.closest('[data-go]')) { " + more + 'event.target.click() } });'

interface Variant { name: string; body: string; works: { Enter: boolean; Space: boolean }; result?: string; target?: string }
const enter = { Enter: true, Space: false }
const space = { Enter: false, Space: true }
const variants: Variant[] = [
  { name: 'space on keydown', works: space, body: counter(button + ` onclick="act()" onkeydown="if (event.key === ' ') this.click()"`) },
  { name: 'space on keyup', works: space, body: counter(button + ` onclick="act()" onkeyup="if (event.key === ' ') this.click()"`) },
  { name: 'space on keypress', works: space, body: counter(button + ` onclick="act()" onkeypress="if (event.key === ' ') this.click()"`) },
  { name: 'space by code, default prevented', works: space, body: counter(button + ` onclick="act()" onkeydown="if (event.code === 'Space') { event.preventDefault(); this.click() }"`) },
  { name: 'space by keyCode 32', works: space, body: counter(button + ' onclick="act()" onkeydown="if (event.keyCode === 32) act()"') },
  { name: 'space in an added listener', works: space, body: counter(button, "a.addEventListener('click', act); a.addEventListener('keydown', (event) => { if (event.key === ' ') act() });") },
  { name: 'space delegated to the document', works: space, body: counter(button + ' data-go', delegated("event.key === ' '", 'event.preventDefault(); ')) },
  { name: 'space in bare listeners on the window', works: space, body: counter(button + ' data-go', delegated("event.key === ' '").replaceAll('document.add', 'add')) },
  { name: 'space without a tab stop', works: space, body: counter(` onclick="act()" onkeydown="if (event.key === ' ') this.click()"`) },
  { name: 'space on a heading', works: space, body: counter(` onclick="act()" onkeydown="if (event.key === ' ') act()"`, '', 'h2') },
  { name: 'space on rows that a script draws', works: space, target: '.row', body: rows(' ', 'row.tabIndex = 0;') },
  { name: 'enter on keydown', works: enter, body: counter(button + ` onclick="act()" onkeydown="if (event.key === 'Enter') this.click()"`) },
  { name: 'enter on keyup', works: enter, body: counter(button + ` onclick="act()" onkeyup="if (event.key === 'Enter') this.click()"`) },
  { name: 'enter on keypress by keyCode 13', works: enter, body: counter(button + ' onclick="act()" onkeypress="if (event.keyCode === 13) this.click()"') },
  { name: 'enter by code, default prevented', works: enter, body: counter(button + ` onclick="act()" onkeydown="if (event.code === 'Enter') { event.preventDefault(); this.click() }"`) },
  { name: 'enter by keyCode 13', works: enter, body: counter(button + ' onclick="act()" onkeydown="if (event.keyCode === 13) act()"') },
  { name: 'enter by which', works: enter, body: counter(button + ' onclick="act()" onkeydown="if (event.which == 13) act()"') },
  { name: 'enter in an added listener', works: enter, body: counter(button, "a.addEventListener('click', act); a.addEventListener('keydown', (event) => { if (event.key === 'Enter') act() });") },
  { name: 'enter delegated to the document', works: enter, body: counter(button + ' data-go', delegated('event.keyCode === 13')) },
  { name: 'enter without a tab stop', works: enter, body: counter(` onclick="act()" onkeydown="if (event.key === 'Enter') this.click()"`) },
  { name: 'enter that stops the event', works: enter, body: counter(button + ` onclick="act()" onkeydown="if (event.key === 'Enter') { event.stopImmediatePropagation(); act() }"`) },
  { name: 'enter on rows that a script draws', works: enter, target: '.row', body: rows('Enter') },
  { name: 'both keys', works: { Enter: true, Space: true }, body: counter(button + ` onclick="act()" onkeydown="if (event.key === ' ' || event.key === 'Enter') this.click()"`) },
  { name: 'both keys without a tab stop', works: { Enter: true, Space: true }, body: counter(' onclick="act()" onkeydown="if (event.keyCode === 32 || event.keyCode === 13) { event.preventDefault(); this.click() }"') },
  { name: 'neither key', works: { Enter: false, Space: false }, body: counter(' onclick="act()"') },
  { name: 'a toggle that knows space', works: space, result: 'on', body: toggle(button, "a.onkeydown = (event) => { if (event.key === ' ') a.click() };") },
  { name: 'a toggle that knows enter', works: enter, result: 'on', body: toggle('', "a.onkeyup = (event) => { if (event.key === 'Enter') a.click() };") },
]

/** Opens the file on its own, without any part of AccessSwarm, and presses one real key. */
async function pressOnce(page: Page, info: TestInfo, name: string, html: string, target: string, key: string) {
  const path = info.outputPath(name + '.html')
  await writeFile(path, html)
  const file = await page.context().newPage()
  await file.goto(pathToFileURL(path).href)
  // A heading can end up with a real button inside.
  await file.locator(target).first().evaluate((element: HTMLElement) => {
    const inner = element.querySelector('button')
    if (!inner && element.tabIndex < 0) element.tabIndex = 0
    ;(inner ?? element).focus()
  })
  await file.keyboard.press(key)
  await file.waitForTimeout(50)
  const value = await file.locator('#out').textContent()
  await file.close()
  return value
}

for (const { name, body, works, result = '1', target = '#a' } of variants) {
  test('one press acts once: ' + name, async ({ page }, info) => {
    await openHarness(page, url)
    const source: Source = { mode: 'user', html: wrap(body) }
    const idle = result === 'on' ? 'off' : '0'
    // The page has to be what the test says it is before the repair says anything.
    for (const key of ['Enter', 'Space'] as const) {
      expect(await pressOnce(page, info, 'original', source.html, target, key), key + ' on the original').toBe(works[key] ? result : idle)
    }
    const run = await runEngine(page, source, undefined, 'swarm')
    expect(run.verificationStatus).toBe('passed')
    for (const key of ['Enter', 'Space']) {
      expect(await pressOnce(page, info, 'repaired', run.html, target, key), key + ' on the repaired page').toBe(result)
    }
    if (works.Enter && works.Space && body.includes('tabindex')) expect(run.diff).toBe('')
  })
}

const spaceOnly = counter(button, "a.onclick = act; a.onkeydown = (event) => { if (event.key === ' ') act() };")
const twoControls = '<div id="b" tabindex="0" role="button">Other</div>' + spaceOnly
const sender = counter(button, "a.onclick = () => { out.value = 'Sent' }; a.onkeydown = (event) => { if (event.key === ' ') a.click() };")
const add = (body: string, script: string) => body + '<script>' + script + '</script>'
/** None of these come from a repair rule. The review has to notice what the keys do, however the page was changed. */
const candidates = [
  { name: 'the working key now acts twice', body: spaceOnly, pass: false, reason: '#a (space)',
    change: "a.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') a.click() });" },
  { name: 'the working key acts twice through a handler on the window', body: spaceOnly, pass: false, reason: '#a (space)',
    change: "window.addEventListener('keyup', (event) => { if (event.code === 'Enter' || event.keyCode === 32) document.activeElement.click() }, true);" },
  { name: 'the working key no longer acts', body: spaceOnly, pass: false, reason: '#a (space)',
    change: "window.addEventListener('keydown', (event) => { if (event.key === 'Enter') a.click(); if (event.key === ' ') event.stopImmediatePropagation() }, true);" },
  { name: 'the new key acts twice', body: spaceOnly, pass: false, reason: 'still fails at #a',
    change: "a.addEventListener('keydown', (event) => { if (event.key === 'Enter') { a.click(); a.click() } });" },
  // An order that is sent twice can show the same words as one that is sent once.
  { name: 'the new key acts twice and nobody sees it', body: sender, result: 'Sent', pass: false, reason: '#a (enter)',
    change: "a.addEventListener('keydown', (event) => { if (event.key === 'Enter') { a.click(); a.click() } });" },
  { name: 'the working key acts twice and nobody sees it', body: sender, result: 'Sent', pass: false, reason: '#a (space)',
    change: "a.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') a.click() });" },
  { name: 'another control acts twice', body: twoControls, pass: false, reason: '#b (enter)',
    setup: "document.getElementById('b').onclick = act; document.getElementById('b').onkeydown = (event) => { if (event.key === 'Enter') act() };",
    change: "for (const node of [a, document.getElementById('b')]) node.addEventListener('keydown', (event) => { if (event.key === 'Enter') node.click() });" },
  { name: 'only the missing key was added', body: spaceOnly, pass: true, reason: undefined,
    change: "a.addEventListener('keydown', (event) => { if (event.key === 'Enter') a.click() });" },
]
for (const { name, body, change, setup = '', result = '1', pass, reason } of candidates) {
  test('the reviewer compares real key presses: ' + name, async ({ page }) => {
    await openHarness(page, url)
    const original: Source = { mode: 'user', html: wrap(add(body, setup)) }
    const candidate: Source = { mode: 'user', html: wrap(add(body, setup) + '<script>' + change + '</script>') }
    const task = (id: string, selector: string): Task => {
      const success = { kind: 'effect' as const, selector, effects: ['dom:#out:' + result] }
      return { id, goal: 'Use it', steps: [{ selector, action: 'enter', success }], success }
    }
    const tasks = [task('one', '#a'), ...(body === twoControls ? [task('other', '#b')] : [])]
    const verdict = await page.evaluate(async ({ original, candidate, tasks, modules }) => {
      const [{ review }, { createBrowserPagePort }] = await Promise.all(modules.map((path) => import(path))) as [typeof import('../src/engine/reviewer'), typeof import('../src/engine/page/bridge')]
      const port = createBrowserPagePort(document.getElementById('probes')!)
      return (await review(port, { patchId: 'by-hand', original, candidate, tasks, target: { kind: 'unreachable-control', selector: '#a', taskIds: ['one'] } })).verdict
    }, { original, candidate, tasks, modules: ['/src/engine/reviewer.ts', '/src/engine/page/bridge.ts'] })
    expect(verdict.pass, JSON.stringify(verdict)).toBe(pass)
    if (reason) expect(verdict.reason).toContain(reason)
  })
}
