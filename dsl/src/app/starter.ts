// Loaded on a first visit and by New project. It diagrams Flow itself and touches most of the language, so it also serves as a smoke test.
export const STARTER = `project "Flow codebase" description "How the canvas editor and the DSL app are built"

type Severity enum { error, warning }
type Diagnostic struct { file: string, line: number, severity: Severity }
type SourceFile struct { name: string, text: string }
type Tokens
type Ast
type BoundModel
type WorkspaceModel
type Layout
type Size

user Developer "Developer"
user Llm "LLM" note "Writes the DSL text"
database LocalStorage "localStorage" note "Local-first, no backend"
artifact Saved "Saved workspace" : WorkspaceModel format "JSON" note "schemaVersion bumps need a migration"
artifact ProjectKey "flow-dsl.project" : SourceFile format "JSON" example "{ \\"files\\": [{ \\"name\\": \\"main.flow\\" }] }"
text Legend "Dashed links name no port"

// The canvas editor (src/)
component CanvasEditor "Canvas editor" {
  in edits : string
  out snapshot : WorkspaceModel
  note "src/: nested diagrams drawn by hand"
  inside {
    box ViewLayer "React view"
    box DomainLayer "Domain (no React)"
    box PersistenceLayer "Persistence"
    frame Core "Layers may only point downward" contains ViewLayer, DomainLayer, PersistenceLayer
    self.edits -> ViewLayer
    ViewLayer -> DomainLayer "commands, useStore"
    PersistenceLayer -> DomainLayer "restore"
    DomainLayer -> PersistenceLayer "toSnapshot"
    DomainLayer -> self.snapshot
  }
}

// The DSL app (dsl/)
component DslApp "DSL app" {
  in typing : SourceFile
  out chart : Layout
  decision "The text is the only source of the diagram; the chart is read-only"
  inside {
    use EditorPane
    use CompileProject
    use ProjectStorage
    use LayoutScheduler
    use ReadOnlyCanvas
    self.typing -> EditorPane.typing
    EditorPane.files -> CompileProject.files
    EditorPane.files -> ProjectStorage.files "autosave after 500 ms"
    CompileProject.problems -> EditorPane.problems "markers"
    CompileProject.workspace -> LayoutScheduler.workspace
    CompileProject.workspace -> ReadOnlyCanvas.workspace
    LayoutScheduler.layout -> ReadOnlyCanvas.layout
    ReadOnlyCanvas.sizes -> LayoutScheduler.sizes "measured"
    LayoutScheduler.layout -> self.chart
  }
}

component EditorPane "Editor pane" {
  in typing : SourceFile
  in problems : Diagnostic multiple optional
  out files : SourceFile
  note "Monaco, one model per file"
}

component CompileProject "compileProject" {
  in files : SourceFile
  out workspace : WorkspaceModel
  out problems : Diagnostic
  throws DomainError
  assumption "The last good Workspace stays on screen while the text has an error"
  inside {
    use Lexer
    use Parser
    use Binder
    use Compiler
    self.files -> Lexer.source
    Lexer.tokens -> Parser.tokens
    Parser.ast -> Binder.ast
    Binder.bound -> Compiler.bound
    Compiler.workspace -> self.workspace
    Lexer.problems -> self.problems
    Parser.problems -> self.problems
    Binder.problems -> self.problems
    Compiler.problems -> self.problems
    Compiler.DomainError -> self.DomainError
  }
}

component Lexer {
  in source : SourceFile
  out tokens : Tokens
  out problems : Diagnostic
}

component Parser "Parser" {
  in tokens : Tokens
  out ast : Ast
  out problems : Diagnostic
  note "Recovers per statement"
}

component Binder {
  in ast : Ast
  out bound : BoundModel
  out problems : Diagnostic
  note "Resolves names, handles and frames"
}

component Compiler {
  in bound : BoundModel
  out workspace : WorkspaceModel
  out problems : Diagnostic
  throws DomainError
}

component LayoutScheduler "LayoutScheduler" {
  in workspace : WorkspaceModel
  in sizes : Size
  out layout : Layout
  note "Debounced; stale results are dropped. ELK runs in a worker"
}

component ReadOnlyCanvas "ReadOnlyCanvas" {
  in workspace : WorkspaceModel
  in layout : Layout
  out sizes : Size
}

component ProjectStorage "ProjectStorage" {
  in files : SourceFile
  todo "Warn before a save fails on a full disk" done
}

// The domain model, shared by both apps (dsl/ keeps a copy)
component Workspace
component DiagramModel "Diagram"
component Placement
component LinkModel "Link"
component ResourceModel "Resource" note "Ten kinds: user, database, component, ..."
component Navigator
component History "History" note "Undo and redo"
library DomainLib "src/domain" contains Workspace, DiagramModel, Placement, LinkModel, ResourceModel, Navigator, History

// Saving (src/persistence)
component WorkspaceLoader
component AutoSaver
component SnapshotMigrator "SnapshotMigrator" note "Older saves must still load"
component LocalStorageRepository "LocalStorageRepository"

diagram Main {
  Developer -> CanvasEditor.edits "draws"
  Llm -> DslApp.typing "writes DSL text"
  CanvasEditor.snapshot -> Saved
  CanvasEditor -> LocalStorage "autosave"
  DslApp -> LocalStorage "autosave"
  ProjectKey -> LocalStorage
  use DomainLib
  use Legend
  on LocalStorage issue "Clearing it loses the work; see docs/clear-saved-data.md"
}

diagram Domain {
  Workspace -> DiagramModel "owns many"
  Workspace -> ResourceModel "registry"
  DiagramModel -> Placement "contains"
  DiagramModel -> LinkModel "contains"
  Placement -> ResourceModel "shows"
  History -> Workspace "snapshots"
  Navigator -> DiagramModel "current level"
  frame Core "Domain: no React, no storage" contains Workspace, DiagramModel, Placement, LinkModel, ResourceModel
  on ResourceModel decision "A Resource is declared once and shown in many Placements"
}

diagram Saving {
  WorkspaceLoader -> SnapshotMigrator "older snapshot"
  SnapshotMigrator -> Workspace "restore"
  Workspace -> AutoSaver "changes"
  AutoSaver -> LocalStorageRepository "debounced save"
  LocalStorageRepository -> LocalStorage
  WorkspaceLoader -> LocalStorageRepository "load"
  on SnapshotMigrator edge-case "Missing fields load as empty"
}
`
