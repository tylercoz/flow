# Flow: guide for coding agents

Flow is a browser-only, local-first diagramming app. Every component holds its own diagram of components, to any depth. Two apps share one domain model: the editor app (`editor/`, canvas editor) and the DSL app (`dsl/`, text language with a read-only chart; it has its own `package.json`).

## Current focus

Develop only the DSL app (`dsl/`). The editor app (`editor/`) is frozen until the user says otherwise: change it only to fix a build break. Run commands from `dsl/`. Do not copy changes between `editor/src/domain/` and `dsl/src/domain/`.

`dsl/` has two modes. **Code mode** (new, the direction) reads a Rust crate with a parser, fills a typed fact list and prints it as code DSL. The **old DSL app** (hand or LLM-written text, `Workspace` model) stays for now: the Flow starter (its own unit tests, e2e views, Types panel) has no replacement until a TypeScript parser exists. The commands below cover both. Model, kinds and limits: `dsl/docs/code-model.md`.

## Never break

- Old saves must still load in `editor/` (frozen). Not required in `dsl/` while the Rust code-model change lands.
- `dsl/src/domain/` is a diverged copy of `editor/src/domain/`. Never overwrite it with the editor files.
- Build, test and lint must pass before a change is done.

## Commands

Run from `dsl/`, or from `editor/` for the editor app. Each has its own `package.json`.

| Command | Does |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | `tsc -b`, then Vite build |
| `npm test` | Vitest, once |
| `npm run lint` | ESLint |
| `npm run test:e2e` | Playwright; starts its own server |

## Read this when

| Document | When |
| --- | --- |
| `README.md` | You need the overview and the folder map |
| `.kiro/steering/structure.md` | You need layers, naming, architecture patterns, coding standards, or where a thing lives |
| `.kiro/steering/tech.md` | You need the stack, versions or tooling |
| `.kiro/steering/product.md` | You need to know what Flow is for |
| `.kiro/steering/engineering-conduct.md` | Always: how to push back and when to ask |
| `.kiro/steering/spec-workflow.md` | You touch `.kiro/specs/` |
| `.kiro/specs/README.md` | You change a feature: find its spec and status |
| `.kiro/specs/flow/requirements.md` | You need the glossary |
| `docs/testing.md` | You write or change tests |
| `docs/schema-migration.md` | You change the saved shape |
| `docs/clear-saved-data.md` | You reset saved data while testing |
| `docs/diagrams/README.md` | You need the structure as diagrams, or you change structure |
| `dsl/README.md` | You touch `dsl/`, or its domain copy |
| `dsl/docs/code-model.md` | You touch Code mode: kinds, facts, links, hiding, limits |
| `dsl/real-crates/README.md` | You want real Rust crates to try in Code mode (git-ignored; `npm run fetch:crates`) |
| `dsl/docs/code-dsl-design.md` | You change the code DSL grammar, printer or compile path |
| `dsl/docs/code-dsl-guide.md` | You write or change code DSL text (its test compiles the examples) |
| `dsl/docs/flow-dsl-guide.md` | You write or change old Flow DSL text or grammar |
