# Flow DSL

A text language for Flow diagrams. The text is the only source: the chart beside the editor is drawn from it and updates as you type. Nodes are placed automatically and cannot be dragged. See `.kiro/specs/flow-dsl/` for the spec and `docs/flow-dsl-guide.md` for the language, written for an LLM to read.

Commands (run from this folder): `npm run dev`, `npm run build`, `npm test`, `npm run lint`, and `npm run test:e2e` for the Playwright tests in `e2e/` (they build the app and serve it on port 5299).

Layout of `src/`:

- `language/` turns text into a `Workspace`: `Lexer`, `Parser`, `Binder`, `Compiler`, `compileSource`.
- `domain/` is the `Workspace` model, copied from the root app's `src/domain`, plus `createResource`. It is the compile target and enforces the rules.
- `layout/` places the nodes of one diagram with ELK.
- `app/` holds the project text, storage and files.
- `view/` is the editor, the read-only chart and the problems list.

Diagrams of how it fits together are in `docs/diagrams/dsl-architecture.mmd` and `dsl-edit-cycle.mmd`.
