# Flow

A browser-only, local-first app for diagramming software. Every component contains its own diagram of components, to any depth. Data stays in the browser. React 19, TypeScript, Vite, React Flow (`@xyflow/react`).

Two apps share one domain model:

- Editor app (`editor/`): canvas editor, built by hand. Paused.
- DSL app (`dsl/`): a text language is the only source and the chart is read-only. See `dsl/README.md`. It has its own `package.json`.

## Commands

Run from `dsl/`, or from `editor/` for the editor app. Each has its own `package.json`.

- `npm run dev`, `npm run build`, `npm test`, `npm run lint`
- `npm run test:e2e` runs the Playwright browser tests in `editor/e2e/`. `npm run test:e2e:ui` shows them running. Failures leave screenshots and traces in `e2e-results/`.

## Layout

- `editor/src/domain/` model and rules, `editor/src/persistence/` save and load, `editor/src/view/` React UI, `editor/src/main.tsx` wires them.
- `editor/e2e/` browser tests. `dsl/` the DSL app.
- `.kiro/specs/` requirements, design and tasks per feature (index in `.kiro/specs/README.md`). `.kiro/steering/` project rules.
- `docs/diagrams/` Mermaid diagrams (index in its `README.md`).
- `docs/testing.md`, `docs/schema-migration.md`, `docs/clear-saved-data.md`.

Coding agents: read `AGENTS.md` first.
