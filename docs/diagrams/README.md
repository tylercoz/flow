# Diagrams

Mermaid diagrams documenting the project. Each diagram lives in its own `.mmd` file in this folder and is listed in the index below.

## Conventions

- One diagram per file, named in kebab-case after its subject (e.g. `system-architecture.mmd`).
- Plain Mermaid source only, with no Markdown fences, so files render in any Mermaid tool.
- Keep diagrams in sync with the code and the specs in `.kiro/specs/`. A hook reviews them on file save.
- Add every new diagram to the index. Remove entries when a diagram is deleted.

## Index

| File | Type | Describes |
| --- | --- | --- |
| [system-architecture.mmd](system-architecture.mmd) | flowchart | Layers (view, domain, persistence), the single `PlacementNode` for every Resource kind including component, ResourcePicker, `main.tsx` composition root, the view selector and what each read-only view disables, and how they connect |
| [domain-model.mmd](domain-model.mmd) | classDiagram | Workspace, Diagram, Placement, Resource (component kind holds a ComponentDefinition and shared child Diagram), ResourceRegistry, DiagramGraph, NodeBounds, ResourceKinds, LinkRules, Link, Navigator, Notifier, History (undo and redo), EditLock and ViewState (read-only views) and shared contracts (`editor/src/domain`) |
| [startup-and-save.mmd](startup-and-save.mmd) | sequence | Load on startup (`WorkspaceLoader`), `History` start, debounced autosave (including restores), `pagehide` flush, save-failure notice |
| [snapshot-v18.mmd](snapshot-v18.mmd) | classDiagram | Shape of the v18 `WorkspaceSnapshot` and the fields added in 18 (all optional on read), which fields migrate from v16 and v17 (`typeId` to `typeIds`, v16 port nodes) and `SnapshotMigrator` |
| [dsl-architecture.mmd](dsl-architecture.mmd) | flowchart | The `dsl/` app: file tabs and text editor, `LiveProject` with its files, the language pipeline (lexer, parser, merge of the files, binder, compiler) building a `Workspace`, layout (`LayoutScheduler`, ELK, `NodeSizes`) and the read-only chart; unit-test blocks on resources and end-to-end diagrams in a Tests group |
| [dsl-edit-cycle.mmd](dsl-edit-cycle.mmd) | sequence | What one keystroke does in `dsl/`: autosave, compile, last-good chart on error, `Navigator` reconcile, layout and node sizes |
| [project-files.mmd](project-files.mmd) | sequence | Project Save and Save As (file picker or download), Open (upload, validation, swap of Workspace, History and Navigator) and the unsaved-changes check (`ProjectFiles`) |
| [code-dataflow.mmd](code-dataflow.mmd) | flowchart | Code mode data flow: Rust source, reader (worker), FactList, hiding, printer, code DSL text, compile back, layout and chart |
| [code-architecture.mmd](code-architecture.mmd) | flowchart | Code mode folders (dsl/src/codeapp, acts, parsers/rust, printer, codelang, hiding, codelayout, codechart) and how they connect, with ixtures/rust |
