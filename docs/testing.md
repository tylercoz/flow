# Testing

Three kinds of test. Run `npm test` (Vitest) and `npm run test:e2e` (Playwright) from `editor/`, or from `dsl/` for the DSL app. Build, test and lint must all pass.

## Unit tests: `editor/src/**/*.test.ts`

- Sit beside the code they test.
- Replace collaborators through the constructor: `CounterIds` for ids, a fake `Scheduler` for timers.
- Logic with a branch lives in a pure module (`DeletePolicy.ts`, `MenuModel.ts`) so it needs no DOM. There is no jsdom setup; do not test layout in Vitest.

## Property tests: `editor/src/**/*.property.test.ts`

Use fast-check. They hold the model's invariants: undo, round trips, cascades, link rules.

- Name the `it` or file header `Feature: <spec-name>, Property <n>: <statement>`, as in `olderSaves.property.test.ts`. The spec's `design.md` lists the numbered properties.
- Use `{ numRuns: 100 }` as the other files do.
- Build inputs with `editor/src/domain/testing/workspaceArbitrary.ts`: `workspaceArb`, `commandArb` and `commandsArb` (random edits), `applyCommand`, `buildWorkspace`, `viewportArb`. `connect.ts` and `showPorts.ts` set up links and visible ports.
- Use `CounterIds` so a failing counterexample is reproducible and shrinks.
- Coordinates are quarter steps, so JSON round trips never meet `-0`, `NaN` or float drift.
- Helpers under `testing/` are test-only. Production code never imports them.

## Browser tests: `editor/e2e/*.spec.ts`

Add one when a change affects what the canvas draws or how it reacts to the pointer.

- Import `test` and `expect` from `editor/e2e/fixtures.ts`, not from `@playwright/test`. Its `page` fixture fails the test on any uncaught page error.
- `seed(build)` stores a workspace built with the real domain API, then the app loads it. Prefer it to clicking through setup.
- Helpers: `pane(page)`, `node(page, text)`, `openEditor(page, text, 'Entries' | 'Definition')`, `dragBetween(page, from, to)`.
- The config starts its own Vite server on port 5199 (`dsl/`: 5299). Set `E2E_PORT` to run beside another copy.
- Failures leave screenshots and traces in `e2e-results/` (git-ignored).

## DSL app: extra tests

- `dsl/src/language/guide.test.ts` compiles every `flow valid` block of `dsl/docs/flow-dsl-guide.md` and expects an error from every `flow invalid` block. A new language form must appear in the guide or this test fails.
- `dsl/src/language/compatibility.test.ts` holds samples of old text forms. Keep every sample; add one for a form you change.
- `dsl/e2e/` runs the chart in a browser. It builds the app first.

## Saved data

A change to the snapshot shape needs a test that loads an older snapshot. See `docs/schema-migration.md`.
