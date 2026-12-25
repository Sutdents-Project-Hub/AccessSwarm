import { expect, test } from '@playwright/test'
import { openHarness, replayWithKeys, runEngine } from '../cli/browser'
import type { Source } from '../src/engine/contracts'

const wrap = (body: string, script = '', attributes = ''): Source => ({
  mode: 'user',
  html: '<!doctype html><html lang="en"' + attributes + '><head><title>Harbour cinema</title><style>[hidden]{display:none!important}</style></head><body><main><h1>Harbour cinema</h1>'
    + body + '<p id="note" role="status">Nothing chosen</p></main><script>const note = document.getElementById("note"), say = (text) => { note.textContent = text }\n' + script + '</script></body></html>',
})

/** One tab stop for the whole group. The arrow keys move it, and nothing else does. */
const move = `function move(event, items, step) {
    const from = items.indexOf(event.target), to = items[from + step]
    if (from < 0 || !to) return
    event.preventDefault(); items[from].tabIndex = -1; to.tabIndex = 0; to.focus()
  }\n`
const seats = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'C1', 'C2', 'C3']
const grid = (first: string) => '<div role="grid" id="plan" aria-label="Seats">' + [0, 3, 6].map((start) => '<div role="row">'
  + seats.slice(start, start + 3).map((id) => `<button role="gridcell" id="${id}" tabindex="${id === first ? 0 : -1}">${id}</button>`).join('') + '</div>').join('') + '</div><button id="save">Save</button>'
const gridScript = move + `const plan = document.getElementById('plan'), cells = [...plan.querySelectorAll('button')]
  plan.onclick = (event) => { if (cells.includes(event.target)) say('Seat ' + event.target.id) }
  document.getElementById('save').onclick = () => say('Saved')
  plan.onkeydown = (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 }[event.key], from = cells.indexOf(event.target)
    if (Math.abs(step) === 1 && Math.floor((from + step) / 3) !== Math.floor(from / 3)) return
    if (step) move(event, cells, step)
  }`

const working: Record<string, Source> = {
  'a seat plan that starts in its first corner': wrap(grid('A1'), gridScript),
  'a seat plan that starts in the middle': wrap(grid('B2'), gridScript),
  'a carousel whose buttons each sit in a box': wrap(`<div id="reel" role="group" aria-roledescription="carousel" aria-label="This week">
    ${['Vertigo', 'Alien', 'Heat'].map((name, index) => `<div class="slide"><button tabindex="${index ? -1 : 0}">${name}</button></div>`).join('')}</div>`,
  move + `const reel = document.getElementById('reel'), items = [...reel.querySelectorAll('button')]
    for (const item of items) item.onclick = () => { for (const other of items) other.tabIndex = other === item ? 0 : -1; say(item.textContent) }
    reel.onkeydown = (event) => move(event, items, { ArrowRight: 1, ArrowLeft: -1 }[event.key])`),
  'tabs that open on the last one and stop at the ends': wrap(`<div role="tablist" id="days" aria-label="Day">
    ${['Fri', 'Sat', 'Sun'].map((day, index) => `<button role="tab" id="${day}" aria-selected="${index === 2}" tabindex="${index === 2 ? 0 : -1}">${day}</button>`).join('')}</div>`,
  move + `const days = document.getElementById('days'), items = [...days.children]
    for (const item of items) item.onclick = () => { for (const other of items) other.setAttribute('aria-selected', other === item); say('Films on ' + item.id) }
    days.onkeydown = (event) => move(event, items, { ArrowRight: 1, ArrowLeft: -1 }[event.key])`),
  'a toolbar that is read from right to left': wrap(`<div role="toolbar" id="bar" aria-label="Text">
    ${['Bold', 'Italic', 'Link'].map((name, index) => `<button tabindex="${index ? -1 : 0}">${name}</button>`).join('')}</div>`,
  move + `const bar = document.getElementById('bar'), items = [...bar.children]
    for (const item of items) item.onclick = () => say(item.textContent + ' pressed')
    bar.onkeydown = (event) => move(event, items, { ArrowLeft: 1, ArrowRight: -1 }[event.key])`, ' dir="rtl"'),
  'a heading that only a skip link moves focus to': wrap('<a href="#films">Skip to the films</a><h2 id="films" tabindex="-1">Films</h2><label>Name <input id="name"></label>'),
  'a card whose picture repeats the link of its title': wrap(`<article><a href="/vertigo" tabindex="-1"><img alt="Vertigo" width="40" height="40" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E"></a>
    <h2><a href="/vertigo">Vertigo</a></h2></article>`),
  'a menu bar whose first item opens a menu': wrap(`<ul role="menubar" id="bar" aria-label="Main">
    <li role="none"><button role="menuitem" id="visit" aria-haspopup="menu" aria-expanded="false" tabindex="0">Visit</button>
      <ul role="menu" id="sub" aria-label="Visit" hidden><li role="none"><button role="menuitem" tabindex="-1">Hours</button></li><li role="none"><button role="menuitem" tabindex="-1">Prices</button></li></ul></li>
    <li role="none"><button role="menuitem" id="shop" tabindex="-1">Shop</button></li></ul>`,
  `const [bar, visit, sub, shop] = ['bar', 'visit', 'sub', 'shop'].map((id) => document.getElementById(id)), inner = [...sub.querySelectorAll('button')]
    const show = (open) => { sub.hidden = !open; visit.setAttribute('aria-expanded', open) }
    visit.onclick = () => { show(sub.hidden); if (!sub.hidden) inner[0].focus() }
    for (const item of [...inner, shop]) item.onclick = () => { show(false); say(item.textContent) }
    bar.onkeydown = (event) => {
      if (inner.includes(event.target)) {
        if (/ArrowDown|ArrowUp/.test(event.key)) { event.preventDefault(); inner[1 - inner.indexOf(event.target)].focus() }
        if (event.key === 'Escape') { show(false); visit.focus() }
      } else if (/ArrowRight|ArrowLeft/.test(event.key)) {
        const other = event.target === visit ? shop : visit
        event.preventDefault(); event.target.tabIndex = -1; other.tabIndex = 0; other.focus()
      } else if (event.key === 'ArrowDown' && event.target === visit) { event.preventDefault(); show(true); inner[0].focus() }
    }`),
  'radio buttons of its own that answer the space bar': wrap(`<div role="radiogroup" id="kinds" aria-label="Ticket">
    ${['Adult', 'Child', 'Senior'].map((kind, index) => `<div role="radio" tabindex="${index ? -1 : 0}" aria-checked="${!index}">${kind}</div>`).join('')}</div>`,
  `const kinds = document.getElementById('kinds'), items = [...kinds.children]
    const pick = (item) => { for (const other of items) { other.setAttribute('aria-checked', other === item); other.tabIndex = other === item ? 0 : -1 } say(item.textContent) }
    for (const item of items) item.onclick = () => pick(item)
    kinds.onkeydown = (event) => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key], next = items[(items.indexOf(event.target) + step + 3) % 3]
      if (step) { event.preventDefault(); pick(next); next.focus() }
      if (event.key === ' ') { event.preventDefault(); pick(event.target) }
    }`),
  'a button that opens a popover': wrap('<button popovertarget="fare">Fares</button><div popover id="fare"><p>Adults 12, children 6</p></div>'),
  'a combobox with an arrow that only repeats the down key': wrap(`<label for="film">Film</label><input id="film" role="combobox" aria-expanded="false" aria-controls="list" autocomplete="off">
    <button id="arrow" tabindex="-1" aria-label="Films">▾</button><ul id="list" role="listbox" aria-label="Films" hidden><li role="option" id="vertigo">Vertigo</li><li role="option" id="alien">Alien</li></ul>`,
  `const [film, arrow, list] = ['film', 'arrow', 'list'].map((id) => document.getElementById(id)), options = [...list.children]; let at = -1
    const show = (open) => { list.hidden = !open; film.setAttribute('aria-expanded', open); if (!open) { at = -1; film.removeAttribute('aria-activedescendant') } }
    const choose = (option) => { film.value = option.textContent; show(false); say(option.textContent) }
    film.onclick = () => show(list.hidden)
    arrow.onclick = () => { show(list.hidden); film.focus() }
    list.onclick = (event) => { if (options.includes(event.target)) choose(event.target) }
    film.onkeydown = (event) => {
      if (event.key === 'ArrowDown') { event.preventDefault(); if (list.hidden) show(true); at = (at + 1) % options.length; film.setAttribute('aria-activedescendant', options[at].id) }
      if (event.key === 'Enter' && at >= 0) { event.preventDefault(); choose(options[at]) }
      if (event.key === 'Escape') show(false)
    }`),
}

for (const delay of [30, 120, 400]) working['a menu that closes ' + delay + ' ms after the pointer has left'] = wrap(`<nav id="nav"><button id="plans" aria-controls="tray">Plans</button><div id="tray" hidden><button id="details">See details</button></div></nav>
    <dialog id="sheet" aria-label="Plan"><label>Plan code <input id="code" readonly value="F8"></label><button id="close">Close</button></dialog>`,
  `const [nav, tray, sheet, code] = ['nav', 'tray', 'sheet', 'code'].map((id) => document.getElementById(id))
    nav.onmouseenter = document.getElementById('plans').onclick = () => { tray.hidden = false }
    nav.onmouseleave = () => setTimeout(() => { tray.hidden = true }, ${delay})
    document.getElementById('details').onclick = () => sheet.showModal()
    code.onclick = () => code.select()
    document.getElementById('close').onclick = () => sheet.close()`)
working['a number field with buttons that only change its value'] = wrap(`<label for="count">Tickets</label><button id="less" tabindex="-1" aria-label="One less">−</button>
  <input id="count" type="number" value="2" min="0"><button id="more" tabindex="-1" aria-label="One more">+</button>`,
`const count = document.getElementById('count')
  document.getElementById('less').onclick = () => count.stepDown()
  document.getElementById('more').onclick = () => count.stepUp()`)

for (const direction of ['ltr', 'rtl']) working['a ' + direction + ' toolbar entered in the middle, with a last button that is off'] = wrap(`<div role="toolbar" id="bar" aria-label="Text">
    <button id="bold" tabindex="-1">Bold</button><button id="italic">Italic</button><button id="link" tabindex="-1" aria-disabled="true">Link</button></div><button id="save">Save</button>`,
move + `const bar = document.getElementById('bar'), items = [...bar.children]
  for (const item of [...items.slice(0, 2), document.getElementById('save')]) item.onclick = () => say(item.textContent + ' pressed')
  bar.onkeydown = (event) => move(event, items, { ArrowLeft: 1, ArrowRight: -1 }[event.key] * (document.documentElement.dir === 'rtl' ? 1 : -1))`, ` dir="${direction}"`)

for (const [name, source] of Object.entries(working)) test(name + ' stays as it is', async ({ page }) => {
  test.setTimeout(60_000)
  await openHarness(page, '/cli/harness.html')
  const run = await runEngine(page, source, undefined, 'swarm')
  expect(run.remaining).toEqual([])
  expect(run.manualChecks).toEqual([])
  expect(run.html).toBe(source.html)
  for (const task of run.tasks) expect((await replayWithKeys(page, source, task)).pass, task.goal).toBe(true)
})

test('a read-only field that opens something with a click is not called finished', async ({ page }) => {
  test.setTimeout(60_000)
  await openHarness(page, '/cli/harness.html')
  const run = await runEngine(page, wrap(`<label>Fare <input id="fare" readonly value="12"></label><div popover id="parts"><p>Seat 10, booking 2</p></div>
    <label>Code <input id="code" readonly value="H7"></label>`,
  `document.getElementById('fare').onclick = () => document.getElementById('parts').showPopover()
    document.getElementById('code').onclick = () => { window.copied = 'H7' }`), undefined, 'swarm')
  // The first one is repaired. What the second one does cannot be seen, so a person has to look.
  expect(run.remaining).toEqual([])
  expect(run.manualChecks.map(({ selector, reason }) => [selector, reason])).toEqual([['#code', 'no-observed-effect']])
  const task = run.tasks.find(({ steps }) => steps[0].selector === '#fare')!
  expect((await replayWithKeys(page, { mode: 'user', html: run.html }, task)).pass).toBe(true)
})

const lost: Record<string, [Source, string[]]> = {}
for (const listen of ['document.onclick = pick', 'document.addEventListener("click", pick)']) lost['a link and a heading that ' + listen + ' gives a use of their own'] = [
  wrap('<h2 tabindex="-1" id="more">Expand</h2><a href="#plan" id="buy" tabindex="-1">Reserve</a> <a href="#plan" id="info">Plan</a><h2 id="plan">Plan</h2>',
    `const pick = (event) => {
      if (event.target.id === 'more') say('Details')
      if (event.target.id === 'buy') { event.preventDefault(); say('Reserved') }
    }
    ` + listen), ['#more', '#buy']]
lost['a button that fills in more than the field lets a person type'] = [
  wrap('<label>Coupon <input id="code" maxlength="3"></label><button id="redeem" tabindex="-1">Use bonus</button>',
    'document.getElementById("redeem").onclick = () => { document.getElementById("code").value = "BONUS" }'), ['#redeem']]

for (const [name, [source, selectors]] of Object.entries(lost)) test(name + ' is brought within reach', async ({ page }) => {
  test.setTimeout(60_000)
  await openHarness(page, '/cli/harness.html')
  const run = await runEngine(page, source, undefined, 'swarm')
  expect(run.remaining).toEqual([])
  expect(run.manualChecks).toEqual([])
  for (const selector of selectors) {
    const task = run.tasks.find(({ steps }) => steps.at(-1)!.selector === selector)
    expect(task, selector).toBeDefined()
    expect((await replayWithKeys(page, source, task!)).pass, selector).toBe(false)
    expect((await replayWithKeys(page, { mode: 'user', html: run.html }, task!)).pass, selector).toBe(true)
  }
})

test('what only pointing or a drawing shows is left to a person', async ({ page }) => {
  test.setTimeout(60_000)
  await openHarness(page, '/cli/harness.html')
  const pointing = await runEngine(page, wrap('<button id="open">Open</button><button hidden id="next">Save</button>',
    `const next = document.getElementById('next')
    document.getElementById('open').onclick = () => { next.hidden = false }
    next.onclick = () => { next.textContent = 'Saved' }
    document.addEventListener('mouseover', (event) => { if (event.target === next) say('Cost: $50') })`), undefined, 'swarm')
  expect(pointing.manualChecks.map(({ selector, code }) => [selector, code])).toEqual([['#next', 'hover-rule']])
  await openHarness(page, '/cli/harness.html')
  const drawing = await runEngine(page, wrap('<label>Preview <input id="code" value="A12" readonly></label><canvas id="tile" width="40" height="40"></canvas>',
    `const code = document.getElementById('code')
    code.onclick = () => { code.select(); document.getElementById('tile').getContext('2d').fillRect(0, 0, 40, 40) }`), undefined, 'swarm')
  expect(drawing.manualChecks.map(({ selector, reason }) => [selector, reason])).toEqual([['#code', 'no-observed-effect']])
})
