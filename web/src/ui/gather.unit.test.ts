import { expect, test } from 'vitest'
import { gather, pagesIn, separate } from './gather'
import type { SiteFile } from './gather'

const site = (files: Record<string, string | Uint8Array<ArrayBuffer>>): SiteFile[] => Object.entries(files).map(([path, content]) => ({ path, file: new Blob([content]) }))
const dot = Uint8Array.from(atob('R0lGODlhAQABAAAAACw='), (letter) => letter.charCodeAt(0))
const page = `<!DOCTYPE html>
<html lang="en"><head><title>Shop</title>
<link rel="stylesheet" href="css/style.css?v=2" media="screen">
<script defer src='js/app.js'></script>
<link rel="stylesheet" href="https://fonts.example/a.css">
</head><body>
<img src=pics/dot.gif width=10><img src="pics/gone.png" alt="">
<div id="buy">Buy</div><p id="out"></p>
<script src="/js/now.js"></script>
</body></html>`
const files = site({
  'shop/index.html': page, 'shop/about.html': '<p>About</p>', 'shop/docs/index.html': '<p>Docs</p>', 'shop/notes.txt': 'x',
  'shop/css/style.css': "@import 'more.css' print;\n.a { background: url(../pics/dot.gif) } .b { background: url('../pics/lost.png') }", 'shop/css/more.css': 'p { color: black }',
  'shop/js/app.js': 'buy.onclick = () => { out.textContent = "</script>" }', 'shop/js/now.js': 'window.now = document.currentScript.src === ""', 'shop/pics/dot.gif': dot,
})

test('the files a page asks for are written into it, in the order a browser runs them', async () => {
  const { html, joined, missing, left } = await gather(files, 'shop/index.html')
  expect(joined.sort()).toEqual(['shop/css/more.css', 'shop/css/style.css', 'shop/js/app.js', 'shop/js/now.js', 'shop/pics/dot.gif'])
  expect(missing.sort()).toEqual(['shop/pics/gone.png', 'shop/pics/lost.png'])
  expect(left).toEqual([])
  expect(html).toContain('@media print {\np { color: black }\n}')
  expect(html).toMatch(/<style data-accessswarm-file="1" media="screen">/)
  expect(html).toContain('url("data:image/gif;base64,R0lGODlhAQABAAAAACw=")')
  expect(html).toMatch(/<img src="data:image\/gif;file=\d;base64,R0lGODlhAQABAAAAACw=" width=10>/)
  expect(html).toContain('"<\\/script>"')
  expect(html.indexOf('buy.onclick')).toBeGreaterThan(html.indexOf('window.now'))
  expect(html).toContain('href="https://fonts.example/a.css"')
})

test('taking the files out again gives back every character', async () => {
  const { html, pieces } = await gather(files, 'shop/index.html')
  expect(separate(html, pieces)).toBe(page)
  expect(separate(JSON.parse(JSON.stringify(html)) as string, JSON.parse(JSON.stringify(pieces)) as typeof pieces)).toBe(page)
})

test('a repair stays when the files go, and a changed file is kept', async () => {
  const { html, pieces } = await gather(files, 'shop/index.html')
  const repaired = html.replace('<div id="buy">', '<div id="buy" tabindex="0">').replace('width=10>', 'width=10 alt="A dot">').replace('</body>', '<script>repair()</script>\n</body>')
  expect(separate(repaired, pieces)).toBe(page.replace('<div id="buy">', '<div id="buy" tabindex="0">').replace('width=10>', 'width=10 alt="A dot">').replace('</body>', '<script>repair()</script>\n</body>'))
  const restyled = separate(html.replace('color: black', 'color: navy'), pieces)
  expect(restyled).toContain('color: navy')
  expect(restyled).not.toContain('css/style.css')
})

test('the most likely page comes first', () => {
  expect(pagesIn(files)).toEqual(['shop/index.html', 'shop/about.html', 'shop/docs/index.html'])
  expect(pagesIn(site({ 'b.html': '', 'a.htm': '', 'style.css': '' }))).toEqual(['a.htm', 'b.html'])
  expect(pagesIn(site({ 'style.css': '' }))).toEqual([])
})

test('files picked one by one are found by name, unless two share it', async () => {
  const loose = await gather(site({ 'index.html': '<link rel=stylesheet href="css/style.css"><script src="js/app.js"></script>', 'style.css': 'a{}', 'app.js': '1' }), 'index.html')
  expect(loose.joined).toEqual(['style.css', 'app.js'])
  const twins = await gather(site({ 'index.html': '<script src="js/app.js"></script>', 'a/app.js': '1', 'b/app.js': '2' }), 'index.html')
  expect(twins).toMatchObject({ joined: [], missing: ['js/app.js'] })
})

test('modules that load others and files that do not fit are left out and named', async () => {
  const source = '<script type="module" src="main.js"></script><script type="module" src="solo.js"></script><script src="huge.js"></script><img src="a.png">'
  const { html, left, joined, pieces } = await gather(site({
    'index.html': source, 'main.js': 'import { a } from "./a.js"\na()', 'solo.js': 'document.title = "import cost"', 'huge.js': '/*' + 'x'.repeat(950 * 1024) + '*/', 'a.png': dot,
  }), 'index.html')
  expect(left).toEqual(['main.js', 'huge.js'])
  expect(joined).toEqual(['solo.js', 'a.png'])
  expect(html).toContain('<script type="module" src="main.js"></script>')
  expect(separate(html, pieces)).toBe(source)
})

test('a page in an old encoding is read, and its copy says UTF-8', async () => {
  const big5 = Uint8Array.from([...'<meta charset="big5"><p>'].map((letter) => letter.charCodeAt(0)).concat([0xa4, 0xa4, 0xa4, 0xe5], [...'</p>'].map((letter) => letter.charCodeAt(0))))
  expect((await gather(site({ 'index.html': big5 }), 'index.html')).html).toBe('<meta charset="utf-8"><p>中文</p>')
})
