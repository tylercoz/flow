# Specs

Each folder holds `requirements.md`, `design.md` and `tasks.md` (a bug fix uses `bugfix.md` for the first). They must agree; rules in `.kiro/steering/spec-workflow.md`. Start with `flow`: it holds the glossary every other spec uses.

Status comes from the checkboxes in each `tasks.md`.

| Spec | Covers | Status |
| --- | --- | --- |
| `flow` | Base app: components, nested diagrams, links, save and load | Done |
| `resource-nodes` | Database, artifact, user and input-object nodes backed by shared Resources | Done |
| `components-as-resources` | Component becomes a fourth Resource kind; shared child Diagram | Done |
| `component-port-nodes` | Input and output ports drawn as nodes inside a component's Level | Done |
| `component-click-interaction` | Click focuses, click on focus renames, double-click opens | Done except 2 optional tasks: `RenameController` unit tests (1.2) and a jsdom check (5.2) |
| `canvas-double-click-create` | Double-click empty canvas creates a component and starts rename | Done |
| `undo-redo-buttons` | Undo and Redo buttons and shortcuts; snapshot history | Done |
| `view-cleanup` | Refactor of the view layer; no behavior change | Done |
| `configuration-placement-resize-fix` | Bug fix: a Configuration node resized smaller than its content | Done |
| `feature-batch-1` | 44 small to large features (catalog, ports, config entries, annotations, imports and more); schema v18 | Done |
| `flow-dsl` | The `dsl/` app: text language, compiler, auto-layout, read-only chart | Done |

Not built: views, workflows and AI-readable export. They need a design first and have no spec. The deleted `new_features.md` (see git history) listed them as items 45 to 49.
