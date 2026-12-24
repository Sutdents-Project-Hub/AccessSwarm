import { configuredModel } from './model'
import { openHarness, runEngine, withBrowser } from './browser'

const samples = [
  ['Cabin', '<span>Cabin number</span><input id="cabin">'],
  ['Topic', '<span>Topic of discussion</span><textarea id="topic"></textarea>'],
  ['Location', '<span>Pickup city</span><select id="city"><option>Boston</option></select>'],
]

async function main() {
  const client = configuredModel(true, 1)
  if (!client) {
    console.log('Not run. OPENAI_API_KEY is required for the live model check.')
    return
  }
  const start = performance.now()
  let passed = 0
  await withBrowser(async (browser, url) => {
    const page = await browser.newPage()
    await openHarness(page, url)
    for (const [title, content] of samples) {
      const html = `<!doctype html><html lang="en"><head><title>${title}</title></head>
      <body><main><h1>${title}</h1>${content}</main></body></html>`
      const run = await runEngine(page, { mode: 'fixture', html }, [], 'swarm', client)
      const modelPatches = new Set(run.events.flatMap((event) =>
        event.type === 'developer.proposed' && event.data.author === 'model' ? [event.data.id] : []))
      if (run.verificationStatus === 'passed' && run.events.some((event) =>
        event.type === 'reviewer.decided' && event.data.pass && modelPatches.has(event.data.patchId))) passed++
    }
  })
  console.log(JSON.stringify({ passed, total: samples.length, elapsedMs: Math.round(performance.now() - start), ...client.report() }))
  if (passed !== samples.length) process.exitCode = 1
}
main().catch(() => { console.error('Model check failed.'); process.exitCode = 2 })
