# Flow DSL

A text language for Flow diagrams. The text is the only source: the chart beside the editor is drawn from it and updates as you type. Nodes are placed automatically and cannot be dragged. See `.kiro/specs/flow-dsl/` for the spec and `docs/flow-dsl-guide.md` for the language, written for an LLM to read.

Commands (run from this folder): `npm run dev`, `npm run build`, `npm test`, `npm run lint`, and `npm run test:e2e` for the Playwright tests in `e2e/` (they build the app and serve it on port 5299).

Two modes share this app. **Code mode** (the direction) opens a Rust crate and shows it as a chart plus generated code DSL; see `docs/code-model.md` (kinds, facts, limits), `docs/code-dsl-design.md` (grammar, compile path) and `docs/code-dsl-guide.md` (writing code DSL). The **old DSL app** below stays for now because the Flow starter (its own unit tests, e2e views, Types panel) has no replacement until a TypeScript parser exists.

Layout of `src/`:

- `language/` turns text into a `Workspace`: `Lexer`, `Parser`, `Binder`, `Compiler`, `compileSource`.
- `domain/` is the `Workspace` model, copied from the editor app's `editor/src/domain`, plus `createResource`. It is the compile target and enforces the rules.
- `layout/` places the nodes of one diagram with ELK.
- `app/` holds the project text, storage and files.
- `view/` is the editor, the read-only chart and the problems list.

Code mode folders (they do not import `language/` or the old `domain/`): `facts/` (FactList types, ids, Rust profile), `parsers/rust/` (tree-sitter reader), `printer/` (FactList to code DSL), `hiding/` (chart settings), `codelang/` (code DSL to FactList), `codelayout/` (ELK per level), `codechart/` (chart and panels), `codeapp/` (shell, folder picker, worker). Test crates and golden files are in `fixtures/rust/`. Real crates to open in Code mode (git-ignored, `npm run fetch:crates`): `real-crates/`.

## Domain copy

`src/domain/` here was copied from the editor app's `editor/src/domain/` and has since diverged. `dsl/` never imports from `editor/src/`, so the two are kept apart on purpose.

- Not copied (editing and canvas only): `Geometry`, `ResourceTransformer`, `SnapshotRemapper`, and copy and paste, frame membership, relocate, transform and `oneUndoStep` tests.
- Trimmed: `Workspace` (no `copy`, paste or transform), `Diagram`, `WorkspaceSnapshot` (no `Fragment`), `WorkspaceSnapshotMapper`.
- Changed on purpose: `Workspace` adds a `types` getter, and `Navigator.reconcile` falls back to the nearest level that still exists, because a recompile can remove the component you are inside.
- Everything else is identical. Check with `git diff --no-index ../editor/src/domain/<file> src/domain/<file>`.

When you change a shared rule in the editor domain (links, resources, ports, types, history), make the same change here by hand, with its tests. Never overwrite a file here with the editor version; that would restore the trimmed code and drop the changes above. The reverse also holds: a rule fix made here usually belongs in the editor app.

Diagrams of how it fits together are in `../docs/diagrams/`: `dsl-architecture.mmd` and `dsl-edit-cycle.mmd` (old DSL app), `code-dataflow.mmd` and `code-architecture.mmd` (Code mode).
