# Project Structure

## Directory Layout

- `AGENTS.md` - Entry point for coding agents: three hard rules, commands, and an index of the other documents.
- `docs/testing.md`, `docs/schema-migration.md` - How to test, and how to change the saved shape.
- `.kiro/specs/README.md` - Index of specs and their status.


> Paused: only the DSL app (`dsl/`) is under development. The canvas editor (`editor/`) is frozen until the user says otherwise.
- `.kiro/` - Kiro specs, steering, and hooks
- `docs/diagrams/` - Mermaid diagrams (`.mmd`), indexed in `docs/diagrams/README.md`. Keep them current when code, specs, or structure change.
- `editor/` - Paused canvas editor app (`src/`, `e2e/`, `public/`, its own `package.json` and configs). Run its commands from `editor/`.
- `editor/e2e/` - Playwright browser tests (`*.spec.ts`) and their shared `fixtures.ts`. Output goes to the git-ignored `e2e-results/` and `e2e-report/`.
- `dsl/` - Self-contained app where a text DSL is the only source of the diagram (spec: `.kiro/specs/flow-dsl/`). It has its own `package.json`, copies `editor/src/domain`, and never imports from `editor/src/`. Run its commands from `dsl/`. Its `src/` has `language/` (lexer, parser, binder, compiler), `domain/`, `layout/` (ELK), `app/` (text, storage, files) and `view/` (editor and read-only chart); `dsl/e2e/` holds its Playwright tests and `dsl/docs/flow-dsl-guide.md` is the language guide for LLMs, whose examples a test compiles. Code mode (Rust crate to chart) adds these folders in `dsl/src/`, none of which import `language/` or the old `domain/`: `facts/` (`FactList` types, ids, language profile `rustProfile`), `parsers/rust/` (tree-sitter reader: `parseCrate`, name resolution, links; runs in a worker), `printer/` (`printFactList`, FactList to code DSL), `hiding/` (`applyHiding`, pure chart settings), `codelang/` (lexer, parser, binder, `compileCode`: code DSL back to FactList), `codelayout/` (ELK level layout and link crossings), `codechart/` (React Flow chart, info and hiding panels), `codeapp/` (Code mode shell: open a folder, IndexedDB source store, worker call, mode switch). `dsl/fixtures/rust/` holds small crates with `expected.facts.json` golden files. `dsl/docs/code-dsl-guide.md` is the code DSL guide; `codelang/codeGuide.test.ts` compiles its examples and prints them back.
- `docs/clear-saved-data.md` - Console commands to back up or clear the saved workspace and the clipboard after a `schemaVersion` bump.

## Where Things Are

| Topic | Look in |
| --- | --- |
| Undo and redo | `editor/src/domain/History.ts` (snapshot-based; pan and zoom excluded) |
| Which Level is shown | `editor/src/domain/Navigator.ts` |
| Resources and Placements | `editor/src/domain/Resource.ts`, `Placement.ts`, `ResourceRegistry.ts` |
| Link validity | `editor/src/domain/LinkRules.ts` |
| Read-only views | `editor/src/domain/EditLock.ts`, `ViewState.ts` |
| Saved shape and migration | `editor/src/domain/WorkspaceSnapshot.ts`, `editor/src/persistence/SnapshotMigrator.ts` |
| Delete confirmation | `editor/src/view/DeletePolicy.ts`, `DeleteFlow.ts` |
| DSL text to Workspace | `dsl/src/language/compileSource.ts` |
| DSL auto-layout | `dsl/src/layout/` |
| Rust source to FactList | `dsl/src/parsers/rust/parseCrate.ts` |
| FactList to code DSL text, and back | `dsl/src/printer/printFactList.ts`, `dsl/src/codelang/compileCode.ts` |
| Chart settings (hide, collapse, depth) | `dsl/src/hiding/applyHiding.ts` |

## Naming Conventions

- A file that holds one class or React component is PascalCase and named for it: `History.ts`, `Sidebar.tsx`.
- A file of plain functions is camelCase: `linkPath.ts`, `portEdit.ts`.
- Tests sit beside the code: `X.test.ts` (examples), `x.property.test.ts` (fast-check). Test-only helpers live in a `testing/` folder and are never imported by production code.
- Browser tests are `editor/e2e/<topic>.spec.ts`.

## Architecture Patterns

- Layers: `domain` and `persistence` know nothing of React; `view` depends on them. ESLint enforces it.
- `editor/src/main.tsx` is the only composition root. Services are built there and handed to `AppProvider`; classes take collaborators (`IdGenerator`, `Scheduler`) in the constructor, which tests replace.
- Domain stores implement `ObservableStore` (`subscribe`, `getVersion`). The view reads them with `useStore`, which re-renders on every change. Components read the live mutable object.
- Edits go through `Workspace` methods. They enforce the rules and throw `DomainError`; persistence throws `PersistenceError`. Catch only these; rethrow anything else, since it is a bug. `Notifier` shows user-facing notices.
- Logic with a branch goes in a pure module beside the component (`DeletePolicy.ts`, `MenuModel.ts`, `portEdit.ts`) so it is tested without a DOM.
- Undo is snapshot-based: `History` stores `Workspace.capture()` strings. A user action that changes several things must be one undo step.
- Specs follow `.kiro/steering/spec-workflow.md`: reusable components first, classes with one job.

## Coding Standards

- Create and edit files with the file-writing tools (`fs_write`, `str_replace`), not shell redirects or `sed -i`, so the `write` PostToolUse hooks fire.
- Write the minimum necessary amount of code.
- Adhere to CLEAN and YAGNI.
- Delete code that is old and doesn't do anything.
- Comment why the code does something, not what it does.
- Make no unrequested refactors or features; recommend them instead.
- Run the project's build, test and lint commands before calling a change done.
- Keep secrets out of code and logs; use environment variables.
- Prefer the standard library; add a dependency only when it clearly earns its place.
- Handle errors explicitly; never swallow exceptions silently.
- Update the diagrams in `docs/diagrams/` when structure changes.
- In `editor/` (frozen), respect old saved data and project files. A change to the snapshot shape must still load older saves: a missing field loads as empty (`[]`, `{}`, `null`, or the type's empty value), and a renamed or restructured field gets a migration. Reject only data that is corrupt, not data that is old. Add a test that loads an older-shape snapshot.
- In `dsl/`, no backward compatibility is required for now (the Rust code-model change replaces the model; see `dsl/docs/code-model.md`). Saved data is the DSL text, split into project files that share one namespace (`compileProject`) under `flow-dsl.project`. Old saves and old DSL text need not load. The samples in `dsl/src/language/compatibility.test.ts` may be removed when the model changes. Keep `dsl/docs/flow-dsl-guide.md` current (its test fails when a form is missing from it).
