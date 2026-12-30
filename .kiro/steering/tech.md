# Technology Stack

> Paused: only the DSL app (`dsl/`) is under development. The canvas editor (`editor/`) is frozen until the user says otherwise.

## Languages & Runtime

- TypeScript (strict), pinned to `~6.0` because typescript-eslint does not yet support 7.
- ES modules, browser runtime (single-page, local-first, no backend). Node is needed only for tooling.

## Frameworks & Libraries

- React 19 as a thin view layer.
- `@xyflow/react` 13 renders one diagram Level at a time.
- IDs come from `crypto.randomUUID()`.
- `@fontsource-variable/roboto-mono` bundles the UI font, so it works offline.

## Build & Tooling

- Vite 8 with `@vitejs/plugin-react`; `tsc -b` type-checks before the build.
- Vitest 4 and fast-check 4 for tests (`editor/src/**/*.test.ts`, `editor/src/**/*.property.test.ts`).
- Playwright 1.66 (Chromium) for browser tests in `editor/e2e/*.spec.ts`. `editor/e2e/fixtures.ts` seeds the saved workspace with the real domain API (`seed`) and fails a test on any uncaught page error. Add one when a change affects what the canvas draws or how it responds to the pointer, since jsdom cannot lay out React Flow.
- ESLint 10 with typescript-eslint and `eslint-plugin-react-hooks`. `editor/src/domain` and `editor/src/persistence` may not import `react` or `@xyflow/react`.

## DSL app (`dsl/`)

Same stack as above, plus `monaco-editor` (bundled locally, lazy-loaded) for the text editor and `elkjs` (in a worker) for auto-layout. Its browser tests use port 5299. Code mode adds `web-tree-sitter` (0.27) and `tree-sitter-rust` (0.24): both wasm files load in a worker through Vite `?url` imports, offline (recipe and sizes: `dsl/docs/parser-spike.md`). CI is `.github/workflows/dsl.yml`: on push to main and on pull requests it runs, in `dsl/`, `npm ci`, lint, build, `npm test`, then Playwright (Chromium), and uploads the report on failure. Run `npm run build`, `npm test`, `npm run lint` and `npm run test:e2e` from `dsl/`.

## Common Commands

```bash
# run from editor/ (canvas app) or dsl/ (DSL app)
# build: npm run build
# test: npm test
# browser tests: npm run test:e2e (starts its own dev server on port 5199; npm run test:e2e:ui to watch them run)
# lint: npm run lint
# run: npm run dev
```
