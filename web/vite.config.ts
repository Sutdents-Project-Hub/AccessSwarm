import { existsSync, readFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import type { PreviewServer, ViteDevServer } from 'vite'
import { GET as modelStatus } from './api/model.ts'
import { POST } from './api/propose.ts'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'

// Scripts that run inside a sandboxed page are bundled once and imported as text.
const pageScripts: Record<string, string> = {
  'virtual:page-agent': fileURLToPath(new URL('./src/engine/page/agent.ts', import.meta.url)),
  'virtual:page-observer': fileURLToPath(new URL('./src/ui/preview/observer.ts', import.meta.url)),
}

/** The local preview answers with the headers of the public site, so tests meet the same policy. */
function publicHeaders(): Record<string, string> {
  const { headers } = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')) as {
    headers: { source: string; headers: { key: string; value: string }[] }[]
  }
  return Object.fromEntries(headers.filter((entry) => entry.source === '/(.*)').flatMap((entry) => entry.headers.map(({ key, value }) => [key, value])))
}

/** `GET /api/model` for the local servers. Vercel runs the same function by itself. */
function installModelStatus(server: ViteDevServer | PreviewServer) {
  server.middlewares.use('/api/model', (_request, response) => {
    void modelStatus().text().then((body) => {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(body)
    })
  })
}

function installProposalRoute(server: ViteDevServer | PreviewServer) {
  if (server.config.mode === 'verification') return
  const local = resolve(server.config.root, '.env.local')
  if (existsSync(local)) process.loadEnvFile(local)
  server.middlewares.use(async (req, res, next) => {
    if (req.url?.split('?')[0] !== '/api/propose') return next()
    try {
      const headers = new Headers()
      for (const [key, value] of Object.entries(req.headers)) {
        if (value !== undefined) headers.set(key, String(value))
      }
      const init: RequestInit & { duplex: 'half' } = {
        method: req.method, headers, duplex: 'half',
        body: req.method === 'POST' ? Readable.toWeb(req) as ReadableStream<Uint8Array> : undefined,
      }
      const request = new Request('http://' + req.headers.host + '/api/propose', init)
      const response = await POST(request)
      res.writeHead(response.status, Object.fromEntries(response.headers))
      res.end(await response.text())
    } catch {
      res.writeHead(500).end('Proposal unavailable.')
    }
  })
}

export default defineConfig({
  server: { port: 5181, strictPort: true, host: '127.0.0.1' },
  preview: { port: 5191, strictPort: true, host: '127.0.0.1', headers: publicHeaders() },
  plugins: [
    tailwindcss(),
    { name: 'local-proposals', configureServer: installProposalRoute, configurePreviewServer: installProposalRoute },
    { name: 'accessswarm-model-status', configureServer: installModelStatus, configurePreviewServer: installModelStatus },
    {
      // Link previews need a full address. Vercel provides the public host while building.
      name: 'accessswarm-share-address',
      transformIndexHtml: (html) => {
        const host = process.env.VERCEL_PROJECT_PRODUCTION_URL
        return host ? html.replace('content="/share.png"', `content="https://${host}/share.png"`) : html
      },
    },
    {
      name: 'accessswarm-page-agent',
      resolveId(id) {
        if (id in pageScripts) return '\0' + id
      },
      async load(id) {
        const entry = id.startsWith('\0') ? pageScripts[id.slice(1)] : undefined
        if (!entry) return
        const result = await build({
          entryPoints: [entry], bundle: true, write: false, format: 'iife', target: 'es2022',
          minify: true, metafile: true, legalComments: 'inline',
          alias: { 'axe-core': 'axe-core/axe.min.js' },
        })
        for (const input of Object.keys(result.metafile?.inputs ?? {})) {
          if (input.startsWith('src/')) this.addWatchFile(resolve(input))
        }
        return 'export default ' + JSON.stringify(result.outputFiles[0].text)
      },
    },
  ],
  test: { include: ['tests/**/*.unit.test.ts', 'src/ui/**/*.unit.test.ts'] },
})
