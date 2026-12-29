# Project Structure

<!-- Describe the directory layout and the conventions used to organize code. -->

## Directory Layout

- `.kiro/` - Kiro specs, steering, and hooks
- `docs/diagrams/` - Mermaid diagrams (`.mmd`), indexed in `docs/diagrams/README.md`. Keep them current when code, specs, or structure change.
- `e2e/` - Playwright browser tests (`*.spec.ts`) and their shared `fixtures.ts`. Output goes to the git-ignored `e2e-results/` and `e2e-report/`.
- `dsl/` - Self-contained app where a text DSL is the only source of the diagram (spec: `.kiro/specs/flow-dsl/`). It has its own `package.json`, copies `src/domain`, and never imports from `src/`. Run its commands from `dsl/`. Its `src/` has `language/` (lexer, parser, binder, compiler), `domain/`, `layout/` (ELK), `app/` (text, storage, files) and `view/` (editor and read-only chart); `dsl/e2e/` holds its Playwright tests and `dsl/docs/flow-dsl-guide.md` is the language guide for LLMs, whose examples a test compiles.
- `docs/clear-saved-data.md` - Console commands to back up or clear the saved workspace and the clipboard after a `schemaVersion` bump.

## Naming Conventions

## Architecture Patterns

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
- Respect old saved data and project files. A change to the snapshot shape must still load older saves: a missing field loads as empty (`[]`, `{}`, `null`, or the type's empty value), and a renamed or restructured field gets a migration. Reject only data that is corrupt, not data that is old. Add a test that loads an older-shape snapshot.
- In `dsl/`, the saved data is the DSL text, split into project files that share one namespace (`compileProject`) and stored as `{ files: [{ name, text }] }` under `flow-dsl.project`; the single text of older builds (`flow-dsl.source`) loads as `main.flow`. A grammar change must still accept earlier valid text: add a sample of the old form to `dsl/src/language/compatibility.test.ts` and keep the existing samples, and update `dsl/docs/flow-dsl-guide.md` (its test fails when a form is missing from it).
