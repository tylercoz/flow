import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // React, React Flow and the app are all needed at startup and the app runs offline, so splitting the one chunk would
  // not make anything load sooner. The limit sits just above it to flag real growth.
  build: { chunkSizeWarningLimit: 700 },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.property.test.ts'],
  },
})
