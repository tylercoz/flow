import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// Builds only the spike page, so the real app's config and bundle stay untouched.
const root = fileURLToPath(new URL('.', import.meta.url))
export default defineConfig({
  root,
  worker: { format: 'iife' },
  build: { outDir: fileURLToPath(new URL('../../../.spike-dist', import.meta.url)), emptyOutDir: true },
  preview: { port: 5398, strictPort: true },
  server: { port: 5398, strictPort: true },
})
