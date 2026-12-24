import { expect, test } from '@playwright/test'
import { openHarness, runEngine } from '../cli/browser'

const save = '<button onclick="this.textContent=\'Saved\'">Save</button>'
const wrap = (body: string) => '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Wheel test</title></head><body><main><h1>Wheel test</h1>' + body + '</main></body></html>'
const dial = (script: string) => save + '<div id="dial">5</div><script>const set = (value) => { dial.textContent = value }; const now = () => Number(dial.textContent);' + script + '</script>'
const long = '<p style="height: 3000px">Long text</p>'

/** Only the mouse wheel does something here, so a person has to look. */
const onlyWheel = {
  'an inline handler': save + '<div id="dial" onwheel="this.textContent=\'Changed\'">Change size</div>',
  'a listener that cancels scrolling': dial("dial.addEventListener('wheel', (event) => { event.preventDefault(); set(now() + Math.sign(event.deltaY)) })"),
  'the old mousewheel event': dial("dial.addEventListener('mousewheel', (event) => set(now() + Math.sign(event.deltaY)))"),
  'a value already at its lowest': dial("set(0); dial.addEventListener('wheel', (event) => set(Math.max(0, now() - Math.sign(event.deltaY))))"),
  'a passive listener that writes text': dial("dial.addEventListener('wheel', () => set(now() + 1), { passive: true })"),
  'one listener for a whole list': save + '<ul id="dial"><li><span class="n">1</span></li><li><span class="n">2</span></li></ul><script>dial.addEventListener(\'wheel\', (event) => { const n = event.target.closest(\'.n\'); if (n) { event.preventDefault(); n.textContent = Number(n.textContent) + 1 } })</script>',
  'a drawing nobody can read from outside': save + '<canvas id="dial" width="200" height="100" role="img" aria-label="Map"></canvas><script>dial.addEventListener(\'wheel\', (event) => { event.preventDefault(); dial.getContext(\'2d\').scale(1.1, 1.1) })</script>',
}
for (const [name, body] of Object.entries(onlyWheel)) {
  test('a control that needs the wheel stays open: ' + name, async ({ page }) => {
    await openHarness(page, '/cli/harness.html')
    const run = await runEngine(page, { mode: 'user', html: wrap(body) }, undefined, 'swarm')
    expect(run.verificationStatus).toBe('needs-manual-confirmation')
    expect(run.manualChecks).toEqual([expect.objectContaining({ code: 'unsupported-event', selector: body.includes('id="dial"') ? '#dial' : undefined })])
  })
}

test('slides that only the wheel turns stay open for the whole page', async ({ page }) => {
  await openHarness(page, '/cli/harness.html')
  const body = save + '<section id="one">First</section><section id="two" hidden>Second</section><script>window.addEventListener(\'wheel\', (event) => { event.preventDefault(); one.hidden = event.deltaY > 0; two.hidden = !one.hidden }, { passive: false })</script>'
  const run = await runEngine(page, { mode: 'user', html: wrap(body) }, undefined, 'swarm')
  expect(run.manualChecks.map(({ code, description }) => [code, description])).toEqual([['unsupported-event', 'The page reacts to the mouse wheel. Check that a key does the same.']])
})

/** Ordinary pages that also listen to the wheel. None of them should trouble anybody. */
const harmless = {
  'a slider that answers arrow keys': save + '<div id="dial" role="slider" tabindex="0" aria-label="Volume" aria-valuenow="5">5</div><script>const set = (n) => { dial.textContent = n; dial.setAttribute(\'aria-valuenow\', n) }; const now = () => Number(dial.textContent);'
    + "dial.addEventListener('wheel', (event) => { event.preventDefault(); set(now() - Math.sign(event.deltaY)) }); dial.addEventListener('keydown', (event) => { if (event.key === 'ArrowUp') set(now() + 1); if (event.key === 'ArrowDown') set(now() - 1) })</script>",
  'zoom buttons beside the picture': save + '<div><div id="map">Zoom 1</div><button id="more">Zoom in</button></div><script>let z = 1; const zoom = () => { map.textContent = \'Zoom \' + ++z }; map.addEventListener(\'wheel\', (event) => { event.preventDefault(); zoom() }); more.onclick = zoom</script>',
  'slides that also turn with the arrow keys': save + '<section id="one">First</section><section id="two" hidden>Second</section><script>const go = (n) => { one.hidden = n > 0; two.hidden = !one.hidden }; window.addEventListener(\'wheel\', (event) => { event.preventDefault(); go(event.deltaY) }, { passive: false });'
    + "window.addEventListener('keydown', (event) => { if (event.key === 'ArrowDown') go(1); if (event.key === 'ArrowUp') go(-1) })</script>",
  'passive listeners on the window, the document and the body': save + long + "<script>for (const node of [window, document, document.body]) node.addEventListener('wheel', () => { window.seen = true }, { passive: true })</script>",
  'a header that hides while scrolling': '<div id="bar" class="up">Menu bar</div>' + save + long + "<script>window.addEventListener('wheel', (event) => { bar.className = event.deltaY > 0 ? 'down' : 'up' })</script>",
  'smooth scrolling': save + long + "<script>window.addEventListener('wheel', (event) => { event.preventDefault(); document.documentElement.classList.add('gliding'); scrollTo(0, scrollY + event.deltaY) }, { passive: false })</script>",
  'a photo row that scrolls sideways': save + '<div id="row" style="overflow-x: auto; white-space: nowrap; width: 200px" tabindex="0" role="region" aria-label="Photos"><span style="display: inline-block; width: 900px">Wide</span></div><script>row.addEventListener(\'wheel\', (event) => { event.preventDefault(); row.scrollLeft += event.deltaY })</script>',
  'a shadow on a scrolling box': save + '<div id="box" tabindex="0" role="region" aria-label="Terms" style="overflow: auto; height: 60px"><p style="height: 300px">Terms</p></div><script>box.addEventListener(\'wheel\', () => box.classList.add(\'moved\'), { passive: true })</script>',
  'a number field that ignores the wheel': save + '<label>Count <input id="n" type="number" value="1"></label><script>n.addEventListener(\'wheel\', (event) => event.preventDefault())</script>',
  'many rows whose listeners do nothing': save + '<div class="row">Row</div>'.repeat(15) + "<script>for (const row of document.querySelectorAll('.row')) row.addEventListener('wheel', () => {})</script>",
  'a cover that stops scrolling behind it': save + '<div id="veil" style="padding: 9px">Notice</div><script>veil.addEventListener(\'wheel\', (event) => event.preventDefault(), { passive: false })</script>',
}
for (const [name, body] of Object.entries(harmless)) {
  test('a harmless wheel listener is not reported: ' + name, async ({ page }) => {
    await openHarness(page, '/cli/harness.html')
    const run = await runEngine(page, { mode: 'user', html: wrap(body) }, undefined, 'swarm')
    expect(run.manualChecks).toEqual([])
    expect([run.verificationStatus, run.diff]).toEqual(['passed', ''])
  })
}
