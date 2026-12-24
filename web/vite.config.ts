import { existsSync } from 'node:fs'
import { Readable } from 'node:stream'
import type { PreviewServer, ViteDevServer } from 'vite'
import { POST } from './api/propose.ts'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'

const agent = fileURLToPath(new URL('./src/engine/page/agent.ts', import.meta.url))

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
  plugins: [
    tailwindcss(),
    { name: 'local-proposals', configureServer: installProposalRoute, configurePreviewServer: installProposalRoute },
    {
      name: 'accessswarm-page-agent',
      resolveId(id) {
        if (id === 'virtual:page-agent') return '\0' + id
      },
      async load(id) {
        if (id !== '\0virtual:page-agent') return
        const result = await build({
          entryPoints: [agent], bundle: true, write: false, format: 'iife', target: 'es2022',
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
  test: { include: ['tests/**/*.unit.test.ts'] },
})
