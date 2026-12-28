# Design Document

## Overview

`dsl/` is a self-contained Vite app. Its pipeline is `text -> tokens -> AST -> compiled Workspace -> layout -> read-only chart`. The compile target is a copy of `src/domain`, so every existing rule (link handles, reference cycles, type cycles, member lists, entry defaults) is enforced by the code that already enforces it. A copy keeps `dsl/` independent of `src/` (Requirement 1.1). Dead domain code is pruned after the compiler works.

### Key decisions

1. **Text is the only source.** The canvas never writes to the workspace. Each valid edit builds a new `Workspace`; the old one is dropped. There is no sync problem and no undo history in the app (the editor has its own).
2. **Identifiers are names, not UUIDs.** A `ScopedIdGenerator` makes ids from a scope string the compiler sets before each domain call (`res:Auth`, `port:Auth.token`, `place:Main/Auth`). The same names always give the same ids, so React Flow keeps nodes, selection and viewport across edits (Requirements 11.2, 11.3, 14.5).
3. **Newlines are insignificant.** Every statement starts with a keyword or a reference, and every attribute is keyword-led, so the parser needs no indentation or line rule. This is the most forgiving shape for LLM output.
4. **Positions are not in the model.** Layout produces a `LayoutResult` (node id to position and size) that the chart reads. Domain positions stay at zero and are ignored.
5. **Catalog entries are auto-declared on use** (types, exceptions, log channels, env variables). This removes boilerplate and a class of LLM errors. The cost is that a typo creates a new entry. Resource identifiers are never auto-declared.
6. **Port nodes inside a component are shown by rule** (Requirement 9), so the DSL needs no "show" statement.
7. **Layout is ELK**, in a worker, using model order as the tie-break so the output is deterministic. React Flow only draws; it does not lay out. Layout runs only for the diagram on screen.
8. **Link sides are fixed**: source `right`, target `left`. There is no side syntax.
9. **Import is "open a text file as a new project"**, not an `import` statement. The DSL has no file references.

### What the DSL leaves out on purpose

Positions, sizes, waypoints, viewport, port-node hiding and duplicates, link side choice, project timestamps, `importedFrom`, undo history. Each was a canvas gesture or a derived value.

## Grammar

Keywords are reserved. Identifiers are `[A-Za-z_][A-Za-z0-9_]*`. `input-object` and `edge-case` are single keyword tokens.

```
file        := project? item*
project     := 'project' STRING ('description' STRING)?
item        := typeDecl | catalogDecl | resource | diagram
typeDecl    := 'type' ID ( 'enum' '{' ID (','? ID)* '}'
                         | 'struct' '{' (ID ':' typeExpr ','?)* '}' )?
catalogDecl := ('exception' | 'log' | 'env') ID
typeExpr    := ID ('|' ID)* '?'?                     // '?' makes the whole union nullable

resource    := KIND ID STRING? attr* block?          // block only for component, configuration
KIND        := 'user' | 'database' | 'repository' | 'artifact' | 'input-object'
             | 'component' | 'text' | 'configuration' | 'directory' | 'library'
attr        := 'note' STRING | annotation
             | ':' ID                                // artifact, input-object: its one type
             | 'format' STRING | 'example' STRING    // artifact (both), input-object (example), configuration (format)
             | 'remote' STRING                       // repository
             | 'path' STRING                         // directory
             | 'contains' ID (',' ID)*               // directory, library
             | 'preview'                             // configuration
annotation  := ('decision'|'issue'|'todo'|'change'|'edge-case'|'assumption') STRING 'done'?

block (component) := '{' ( port | listing | var | attr | 'inside' '{' diagramBody '}' )* '}'
port        := ('in' | 'out') ID (':' typeExpr)? ('optional' | 'multiple' | 'validate' STRING)*
listing     := ('throws' | 'logs' | 'env' | 'config') ID (',' ID)*
var         := 'var' ID (':' typeExpr)? ('format' STRING)?

block (configuration) := '{' entry* '}'          // a note on the configuration itself goes before the block
entry       := 'entry' (ID | STRING) (':' typeExpr)? ('=' STRING)?
               ('options' '[' STRING (',' STRING)* ']' | 'section' STRING | 'note' STRING | 'defines' ID)*

diagram     := 'diagram' ID '{' diagramBody '}'
diagramBody := stmt*
stmt        := 'use' ID ('as' ID)?
             | ('box' | 'diamond') ID STRING?
             | 'frame' ID STRING? 'contains' ref (',' ref)*
             | 'on' ref annotation
             | ref '->' ref STRING?
ref         := ('self' '.')? ID ('.' ID)*             // node, node.handle, self.handle, node.Config.entry
```

`STRING` is `"..."` with `\" \\ \n` escapes, or `"""..."""` raw multi-line. `//` and `/* */` are comments.

### Reference resolution inside a diagram

A bare `ID` resolves in this order: alias or shape declared in this diagram, then a resource. A resource named in a link, a `contains` list or `on` is placed once if not yet placed. A handle after a component is one of its port names, an exception, log channel, env variable or local variable name, or `Config.key` for a listed configuration's entry.

### Example

```
project "Login"
type Role enum { admin, member }

user Customer
database Users note "One row per account"
artifact Session : string format "JWT"

configuration AuthSettings format "ini" {
  entry "db.host" : string = "localhost" section "db"
}

component Auth "Authentication" {
  in  credentials : string | Role? validate "non-empty"
  out token : string
  throws InvalidLogin
  logs audit
  config AuthSettings
  assumption "Passwords are hashed upstream"
  inside {
    box Check "Verify password"
    self.credentials -> Check
    Check -> self.token "ok"
    Check -> self.InvalidLogin "bad password"
    self.AuthSettings.db.host -> Check
  }
}

diagram Main {
  Customer -> Auth.credentials "submits"
  Auth.token -> Session
  Auth -> Users
}
```

## Architecture

```mermaid
flowchart TD
  subgraph language
    LX[Lexer] --> PS[Parser]
    PS --> AST[Ast]
    AST --> BD[Binder]
    BD --> CP[Compiler]
    SID[ScopedIdGenerator] --> CP
  end
  subgraph domain[domain, copied from src]
    WS[Workspace]
  end
  subgraph layout
    LGB[LayoutGraphBuilder] --> LE[ElkLayoutEngine]
    LS[LayoutScheduler] --> LE
  end
  subgraph app
    LP[LiveProject]
    PST[ProjectStorage]
    TF[TextFiles]
  end
  subgraph view
    ED[EditorPane]
    DP[DiagnosticsPanel]
    RC[ReadOnlyCanvas]
    PB[ProjectBar]
    VM[ViewportMemory]
  end
  CP --> WS
  ED --> LP
  PB --> TF --> LP
  LP --> PST
  LP --> LX
  LP --> CP
  LP --> LS
  WS --> LGB
  LP --> DP
  LP --> RC
  LS --> RC
  VM --> RC
  LP --> ED
```

## Components

Each component has one responsibility and receives its collaborators through its constructor.

### Language

| Component | Responsibility | Interface | Collaborators | Requirements |
|---|---|---|---|---|
| `SourceRange`, `Diagnostic`, `DiagnosticSink` | Shared value types: a range (line, column), a diagnostic (severity, message, range), and a collector. | `report(range, message)`, `all()` | none | 12.1 |
| `Lexer` | Turns text into tokens with ranges. Reports bad characters and unterminated strings and comments. | `tokenize(text): Token[]` | `DiagnosticSink` | 10.1, 10.2, 12.1 |
| `Ast` | Plain node types, one per grammar rule, each with a `SourceRange`. | types only | none | 2 to 8 |
| `Parser` | Recursive descent. On an error it reports, then skips to the next statement keyword or `}`. | `parse(tokens): Ast.File` | `DiagnosticSink` | 2 to 8, 10, 12.1, 12.3 |
| `AstPrinter` (test support) | Prints an AST back to canonical text for round-trip tests. | `print(file): string` | `Ast` | 18.1 |
| `Binder` | Name resolution. Builds a symbol table of resources, diagram scopes, aliases and handles, and the `Bound` result the compiler reads. Reports duplicate and unknown names, handle clashes in a direction, attributes a kind does not take, and frame membership clashes. No domain calls. | `bind(file): Bound` | `DiagnosticSink` | 2.2, 4.4, 6.3 to 6.5, 7.2, 7.4 |
| `ScopedIdGenerator` | Implements `IdGenerator`. Returns `scope`, then `scope#2`, `scope#3` for repeated calls in one scope. | `setScope(scope)`, `next()` | none | 11.2, 11.3 |
| `Compiler` | Walks `Bound` and builds a `Workspace` using the domain API: catalogs first, then resources, then components (ports, listings, port nodes), then diagrams. It sets the id scope before each call, and turns a `DomainError` into a diagnostic at the statement being compiled. It applies the port-node rule (9) and the side-handle rule (7.3). | `compile(file, bound): Workspace` | `Workspace`, `ScopedIdGenerator`, `DiagnosticSink` | 2 to 9, 11, 12 |
| `compileSource(text)` | The one function that runs the pipeline above and stops after the first stage that finds an error. It catches anything unexpected and reports it as a diagnostic. `CompileResult` is `{ workspace, diagnostics }`, with `workspace` null when any error exists. | `compileSource(text): CompileResult` | all of the above | 11.4, 12.1, 12.2 |

### Layout

| Component | Responsibility | Interface | Collaborators | Requirements |
|---|---|---|---|---|
| `LayoutGraphBuilder` | Turns one `Diagram` into a `LayoutGraph`: nodes with sizes, edges, frame hierarchy, and a layer constraint per port node role. Orders nodes by declaration order. | `build(diagram, sizeOf): LayoutGraph` | `Diagram`, `ComponentDefinition` | 13.1, 13.3, 13.4, 13.5, 13.6 |
| `LayoutEngine` (interface) | The contract: graph in, positions and sizes out. | `layout(graph): Promise<LayoutResult>` | none | 13 |
| `ElkLayoutEngine` | Runs ELK (layered, direction right, model order, hierarchy for frames) in a worker. | implements `LayoutEngine` | `elkjs` | 13.1, 13.2, 13.4, 13.7 |
| `LayoutScheduler` | Debounces requests by 300 ms, drops a stale result when a newer request exists, and publishes the latest `LayoutResult`. | `request(diagram)`, `subscribe`, `getVersion` | `LayoutGraphBuilder`, `LayoutEngine`, `NodeSizes` | 13.7 |
| `NodeSizes` | Remembers each node's rendered size by node id, and notifies when one changes. Falls back to a default size per node kind until measured. | `report(id, size)`, `sizeOf(id, kind)`, `subscribe` | none | 13.5 |

### App

| Component | Responsibility | Interface | Collaborators | Requirements |
|---|---|---|---|---|
| `LiveProject` | Holds the text, the last good `Workspace` and the diagnostics. On `setText` it saves, compiles, and keeps the old chart while errors exist. It has the `root` and `diagrams` of a `Workspace`, so a `Navigator` can read it, and tells `onSwap` listeners before subscribers when a new `Workspace` replaces the old one. Implements `ObservableStore`. | `text`, `setText`, `workspace`, `diagnostics`, `onSwap` | `compileSource`, `ProjectStorage` | 1.2, 11, 12.2, 14.6 |
| `ProjectStorage` | Reads and writes the text in `localStorage`, debounced to 1 s. Returns the starter when empty. | `load()`, `save(text)` | `Scheduler` | 1.3, 16.1 |
| `TextFiles` | Download of a `.flow` file and reading an imported file as text. | `export(text, name)`, `read(file)` | none | 16.2, 16.3 |
| `starter` | The starter example text. It is also a test input. | constant | none | 1.3, 16.4 |

### View

| Component | Responsibility | Interface | Collaborators | Requirements |
|---|---|---|---|---|
| `EditorPane` | Monaco editor bound to `LiveProject.text`. Lazy-loaded, bundled locally. | React component | `LiveProject`, `FlowLanguage`, `MarkerAdapter` | 15.1, 15.3 |
| `FlowLanguage` | Monarch token rules and bracket config registered once. | `register(monaco)` | none | 15.1 |
| `MarkerAdapter` | Maps diagnostics to Monaco markers. | `toMarkers(diagnostics)` | `Diagnostic` | 15.2 |
| `EditorBridge` | Lets the diagnostics panel move the editor's cursor without knowing Monaco. | `attach(handler)`, `reveal(range)` | none | 15.2 |
| `DiagnosticsPanel` | Lists diagnostics and a layout failure; clicking a diagnostic moves the editor cursor to it. | React component | `LiveProject`, `LayoutScheduler`, `EditorBridge` | 12.1, 15.2 |
| `ReadOnlyCanvas` | React Flow with dragging, connecting, deleting and zoom-on-double-click off; a double-click opens a component. Asks the `LayoutScheduler` for a layout when the diagram or the measured sizes change, frames the chart until the user moves it, and reports measured sizes. Uses `DiagramProjector` (positions and frame sizes from the `LayoutResult`) and the read-only `PlacementNode`, `ShapeNode`, `PortNode` and `LinkEdge`. | React component | `Navigator`, `LayoutScheduler`, `NodeSizes`, `ViewportMemory` | 13.5, 13.7, 14 |
| `ViewportMemory` | Remembers the pan and zoom of each diagram id. | `get(id)`, `set(id, v)` | none | 14.5 |
| `ProjectBar` | New, Import and Export buttons, with a confirm when the text is not empty. | React component | `TextFiles`, `LiveProject`, `starter` | 16.2 to 16.4 |
| `Navigator`, `Breadcrumb`, `DiagramTabs` (reused) | Level navigation. `Navigator.reconcile` handles a vanished component. | existing | `Workspace` | 14.4, 14.6 |

### Reuse from `src/`

All of `src/domain` is copied into `dsl/src/domain` (it holds `Workspace`, `Navigator`, `Notifier`, `Scheduler`, `ObservableStore` and `ChangeSignal`). Of the view code only the pure helpers and the icons are copied unchanged: `LinkMerger`, `configPreview`, `memberPreview`, `displayName`, `resourceIcons`, `useStore` and `NotificationBar`, with their tests. `PlacementNode`, `ShapeNode`, `PortNode`, `LinkEdge`, `DiagramProjector`, `Breadcrumb` and `DiagramTabs` are written again as read-only versions, because the originals are built around editing (resize handles, rename, drag, menus) and stripping them would leave more code than writing them. The stylesheet is written again for the same reason.

### Domain pruning

The copied domain changes in three ways. `Workspace.createResource` is added, because a declared resource may be placed nowhere, and `createPlacedResource` uses it. `Navigator.reconcile` keeps the longest part of its path that still exists instead of resetting it (Requirement 14.6). The canvas-gesture features go, with their tests: `Workspace.copy/paste/relocate/moveIntoComponent/importComponents/transformResource`, `Diagram.moveNodes/refreshFrames`, `ResourceTransformer`, `SnapshotRemapper`, `Geometry`, `withFreshIds` and `Fragment`. `History`, `ViewState` and the snapshot code stay: many remaining domain tests use them (one-notification and snapshot-equality checks), and removing them means rewriting those tests with no gain for the app.

## Data flow

1. The user types. `EditorPane` calls `LiveProject.setText`.
2. `LiveProject` saves the text and calls `compileSource`. With errors, it publishes the diagnostics and keeps the old workspace. Without, it swaps in the new workspace, tells the `Navigator` (through `onSwap`) to leave a level that is gone, and notifies.
3. `ReadOnlyCanvas` sees the new diagram and calls `LayoutScheduler.request`. The scheduler waits 200 ms of quiet (the first layout of a level runs at once), builds the graph, awaits ELK, and publishes the `LayoutResult`.
4. `ReadOnlyCanvas` renders nodes at the laid-out positions with a CSS transition, and reports measured sizes to `NodeSizes`. A changed size requests another layout.

## Error handling

- The lexer, parser, binder and compiler never throw. Each reports to a `DiagnosticSink`; `compileSource` also wraps the whole run so an unexpected exception becomes one diagnostic.
- A `DomainError` thrown by the workspace becomes a diagnostic at the AST node being compiled. Later statements still compile where possible.
- A layout failure is shown in the diagnostics panel as a warning without a position, and the previous layout stays.
- A stage runs only when the stages before it found no error: a partly parsed file would make the binder report names that are only missing because their statement was skipped.
- A failed `localStorage` write is shown through `Notifier`; it does not stop editing.

## Correctness properties

1. **Determinism.** Compiling the same text twice gives equal workspace snapshots, and laying out the same diagram twice gives equal results. (11.2, 13.2)
2. **Id stability.** Adding a resource at the end of the text leaves every earlier id unchanged. (11.3)
3. **Total.** For any string, `compileSource` returns without throwing. (11.4)
4. **Print round trip.** For any generated AST, `parse(print(ast))` equals the AST. (18.1)
5. **No overlap.** No two sibling nodes in a layout result intersect. (13.1)
6. **Diagnostics keep the last good chart.** After any sequence of edits, the shown workspace equals the compile of the most recent error-free text. (12.2)

## Testing

- Vitest unit tests per component, with fast-check for the properties above.
- A guide test extracts the fenced `flow` blocks from `flow-dsl-guide.md`; blocks marked `valid` must compile with no diagnostics, and the set of statement forms they use must equal the grammar's statement list (17.2, 17.3).
- Playwright (port 5299): type text in Monaco and see nodes appear; type an error and see the marker and the old chart; import a file; open a component by double-click; reload and see the text restored.
- Every grammar change adds a sample of the older syntax to a compatibility test (18.1).

## Dependencies

New in `dsl/package.json`: `monaco-editor` (bundled from `editor.api` plus `features/register.all`, with Vite's `?worker` import for the editor worker only, so no language bundles) and `elkjs` (its `elk-api` and `elk-worker.min.js`, started with `new Worker(new URL(...))`). Vite builds workers as classic scripts (`worker.format: 'iife'`). Everything else matches the root app: React 19, `@xyflow/react` 13, Vite 8, Vitest 4, fast-check 4, Playwright, ESLint 10, TypeScript `~6.0`.

## Requirement coverage

| Requirement | Components |
|---|---|
| 1 | `LiveProject`, `ProjectStorage`, `starter`, scaffold |
| 2 to 8, 10 | `Lexer`, `Parser`, `Ast`, `Binder`, `Compiler` |
| 9 | `Compiler` |
| 11, 12 | `compileSource`, `ScopedIdGenerator`, `DiagnosticSink`, `LiveProject` |
| 13 | `LayoutGraphBuilder`, `ElkLayoutEngine`, `LayoutScheduler`, `NodeSizes` |
| 14 | `ReadOnlyCanvas`, `ViewportMemory`, `Navigator`, `Breadcrumb`, `DiagramTabs` |
| 15 | `EditorPane`, `FlowLanguage`, `MarkerAdapter`, `DiagnosticsPanel` |
| 16 | `ProjectStorage`, `TextFiles`, `ProjectBar`, `starter` |
| 17 | `flow-dsl-guide.md`, guide test |
| 18 | compatibility test, steering and diagram updates |
