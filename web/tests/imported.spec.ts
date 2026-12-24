import { expect, test } from '@playwright/test'
import { checkTabOrder, openHarness, replayWithKeys, runEngine } from '../cli/browser'

const url = '/cli/harness.html'
const pageHtml = (body: string) => '<!doctype html><html lang="en"><head><title>Import exercise</title></head><body><main><h1>Import exercise</h1>' + body + '</main></body></html>'
const fixtures = [
  {
    name: 'working inline handler and inert button', target: '#order', kind: '',
    body: '<label for="name">Name</label><input id="name"><button id="order" onclick="out.textContent=\'Ordered\'">Order</button><button id="noop">No action</button><p id="out"></p>',
    status: 'Ordered',
  },
  {
    name: 'registered click on a div', target: '#send', kind: 'unreachable-control',
    body: '<div id="send">Send</div><p id="out"></p><script>document.getElementById(\'send\').addEventListener(\'click\',()=>{document.getElementById(\'out\').textContent=\'Thanks\'});</script>',
    status: 'Thanks',
  },
  {
    name: 'container delegation to its child', target: '#save', kind: 'unreachable-control',
    body: '<section id="container"><div id="save" data-action="save">Save</div><div id="other">Information</div></section><p id="out"></p><script>container.addEventListener(\'click\',e=>{if(e.target.closest(\'[data-action]\')) out.textContent=\'Saved\'});</script>',
    status: 'Saved',
  },
  {
    name: 'link without href', target: '#link', kind: 'unreachable-control',
    body: '<a id="link" onclick="out.textContent=\'Opened\'">Open</a><p id="out"></p>', status: 'Opened',
  },
  {
    name: 'custom checkbox bound to pointerdown', target: '#accept', kind: 'unreachable-control',
    body: '<div id="accept" role="checkbox" aria-checked="false" onpointerdown="this.setAttribute(\'aria-checked\',\'true\');out.textContent=\'Accepted\'">Accept</div><p id="out"></p>',
    status: 'Accepted',
  },
  {
    name: 'blocked external resources with local handler', target: '#continue', kind: '',
    body: '<script src="https://outside.invalid/blocked.js"></script><img src="https://outside.invalid/photo.png" alt="Poster"><button id="continue" onclick="out.textContent=\'Continued\'">Continue</button><p id="out"></p>',
    status: 'Continued',
  },
  {
    name: 'malformed markup', target: '#open', kind: 'unreachable-control',
    body: '<div id="open" onclick="out.textContent=\'Opened\'">Open</div><p id="out">Pending', status: 'Opened',
  },
  {
    name: 'static content', target: '', kind: '',
    body: '<p>Welcome to the library.</p>', status: '',
  },
]

for (const fixture of fixtures) {
  test('imported ' + fixture.name, async ({ page }) => {
    await page.route('**://outside.invalid/**', (route) => route.abort())
    await openHarness(page, url)
    const source = { mode: 'user', html: pageHtml(fixture.body) } as const
    const result = await runEngine(page, source, undefined, 'swarm')
    const scan = result.events.find((event) => event.type === 'explorer.completed')
    const relevant = scan?.data.barriers.filter((item) => item.selector === fixture.target) ?? []
    expect(relevant.map((item) => item.kind)).toEqual(fixture.kind ? [fixture.kind] : [])
    if (!fixture.kind) expect(result.diff).toBe('')
    expect(result.remaining.filter((item) => item.selector === fixture.target)).toEqual([])
    if (fixture.name.includes('inert')) expect(result.beforeInspection.noEffect).toContainEqual({ selector: '#noop', description: 'No action' })
    if (fixture.name.includes('delegation')) expect(scan?.data.barriers.map((item) => item.selector)).not.toContain('#container')
    if (fixture.name.includes('external')) expect(result.exclusions.join(' ')).toContain('Excluded page scripts')
    const repaired = { ...source, html: result.html }
    expect((await checkTabOrder(page, repaired)).matches).toBe(true)
    if (!fixture.target) {
      expect(result.tasks).toEqual([])
      return
    }
    const task = result.tasks.find((item) => item.steps[0].selector === fixture.target)
    if (!task) throw new Error('No evidenced task for ' + fixture.target)
    const real = await replayWithKeys(page, repaired, task)
    expect(real.pass, JSON.stringify(real.steps)).toBe(true)
    const frame = page.frameLocator('#preview iframe')
    if (fixture.status) await expect(frame.locator('#out')).toHaveText(fixture.status)
  })
}
