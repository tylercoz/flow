// Bundles cli.ts for node with Vite (the parser is TypeScript with extensionless imports).
import { build } from 'vite'

await build({
  configFile: false,
  logLevel: 'warn',
  build: {
    ssr: 'scripts/compiler-facts/cli.ts',
    outDir: 'node_modules/.cache/compiler-facts',
    emptyOutDir: true,
    rollupOptions: { output: { entryFileNames: 'cli.mjs', format: 'es' } },
  },
})
