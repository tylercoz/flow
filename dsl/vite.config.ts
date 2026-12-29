import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Classic worker scripts: `new Worker(url)` without a type loads one, and elkjs's worker is a plain script.
  worker: { format: 'iife' },
  // The Monaco editor chunk (about 4 MB) is loaded lazily and cannot be made smaller, so the default 500 kB warning
  // would always fire. The limit sits just above it, so only growth of that chunk warns.
  build: { chunkSizeWarningLimit: 4200 },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.property.test.ts'],
  },
})
