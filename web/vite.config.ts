import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'

const agent = fileURLToPath(new URL('./src/engine/page/agent.ts', import.meta.url))

export default defineConfig({
  server: { port: 5181, strictPort: true, host: '127.0.0.1' },
  plugins: [
    tailwindcss(),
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
