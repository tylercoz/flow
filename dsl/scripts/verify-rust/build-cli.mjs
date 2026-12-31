// Bundles cli.ts for node with Vite (the parser is TypeScript with extensionless imports).
import { build } from 'vite'

await build({
  configFile: false,
  logLevel: 'warn',
  build: {
    ssr: 'scripts/verify-rust/cli.ts',
    outDir: 'node_modules/.cache/verify-rust',
    emptyOutDir: true,
    rollupOptions: { output: { entryFileNames: 'cli.mjs', format: 'es' } },
  },
})

