import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { build } from 'esbuild'
import { openHarness, replayWithKeys, runEngine } from '../cli/browser'
import type { Source } from '../src/engine/contracts'

const url = '/cli/harness.html'
const wrap = (body: string, css = ''): Source => ({
  mode: 'user',
  html: '<!doctype html><html lang="en"><head><title>Tea house</title><style>' + css + '</style></head><body>' + body + '</body></html>',
})

/** A page as it comes out of a React build, where one listener at the root serves every element. */
async function reactPage(code: string, css = ''): Promise<Source> {
  const { outputFiles } = await build({
    stdin: { contents: "import React, { useState } from 'react'; import { createRoot } from 'react-dom/client';" + code
      + "createRoot(document.getElementById('root')).render(<App/>)", loader: 'jsx', resolveDir: fileURLToPath(new URL('..', import.meta.url)) },
    bundle: true, minify: true, write: false, format: 'iife', define: { 'process.env.NODE_ENV': '"production"' },
  })
  return wrap('<div id="root"></div><script>' + outputFiles[0].text.replaceAll('</script', '<\\/script') + '</script>', css)
}

test('a React page is repaired where its own elements react, and its root is not reported', async ({ page }) => {
  test.setTimeout(90_000)
  await openHarness(page, url)
  const run = await runEngine(page, await reactPage(`
    function App() {
      const [picked, setPicked] = useState('')
      const [liked, setLiked] = useState(false)
      return <main><h1>Tea house</h1><p role="status">{picked && 'You chose ' + picked}</p>
        <input placeholder="Your name…"/>
        <div className="card" onClick={() => setPicked('Oolong')}>
          <span className="heart" onClick={(event) => { event.stopPropagation(); setLiked(!liked) }}>{liked ? 'Liked' : 'Like'}</span>
          <h2>Oolong</h2><p>Four dollars</p></div></main>
    }`, '.card { cursor: pointer; padding: 8px }'), undefined, 'swarm')
  expect(run.remaining).toEqual([])
  expect(run.manualChecks).toEqual([])
  const names = run.events.flatMap((event) => event.type === 'explorer.completed' ? event.data.barriers : []).map(({ description }) => description)
  expect(names).toEqual(['Your name…', 'Like Oolong Four dollars', 'Like'])
  expect(run.html).toContain('{"selector":"input[placeholder=\\"Your name…\\"]","attribute":"aria-label","value":"Your name"}')
  for (const task of run.tasks) expect((await replayWithKeys(page, { mode: 'user', html: run.html }, task)).pass).toBe(true)
})

test('a double click in a React page is left to a person', async ({ page }) => {
  await openHarness(page, url)
  const run = await runEngine(page, await reactPage(`
    function App() {
      const [open, setOpen] = useState(false)
      return <main><h1>Tea house</h1><button onClick={() => setOpen(true)}>Open</button><p>{open ? 'Open now' : 'Closed'}</p>
        <p onDoubleClick={() => setOpen(false)}>Rename me</p></main>
    }`), undefined, 'swarm')
  expect(run.remaining).toEqual([])
  expect(run.manualChecks.map(({ description }) => description)).toEqual(['"Rename me" reacts to a double click. Check that a key does the same.'])
})

test('a control inside a clickable card is repaired without hiding it from screen readers', async ({ page }) => {
  test.setTimeout(60_000)
  await openHarness(page, url)
  const run = await runEngine(page, wrap(`<main><h1>Tea house</h1>
    <div id="card" style="cursor:pointer"><h2>Oolong</h2><p>Four dollars</p><span id="like">Like</span></div><p id="note" role="status"></p></main>
    <script>card.onclick = () => { note.textContent = 'Opened' };
    like.onclick = (event) => { event.stopPropagation(); like.textContent = like.textContent === 'Like' ? 'Liked' : 'Like' }</script>`), undefined, 'swarm')
  expect(run.remaining).toEqual([])
  for (const task of run.tasks) expect((await replayWithKeys(page, { mode: 'user', html: run.html }, task)).pass).toBe(true)
})
