import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Classic worker scripts: `new Worker(url)` without a type loads one, and elkjs's worker is a plain script.
  worker: { format: 'iife' },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.property.test.ts'],
  },
})
