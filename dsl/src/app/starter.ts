import type { SourceFile } from '../language/compileSource'
import { DEFAULT_FILE } from './fileNames'
// Loaded on a first visit and by New project. It diagrams Flow itself, down to the parts that implement each component,
// and touches most of the language, so it also serves as a smoke test. Open any component to see how it is built.
export const STARTER = `project "Flow codebase" description "How the canvas editor and the DSL app are built, level by level"

// Every type is declared with the shape of the TypeScript type it stands for. A struct field holds one plain type, so a
// list shows as its length or first item; a comment says where that is so.
type Severity enum { error, warning }
// language/diagnostics.ts. file is empty when a text is compiled on its own.
type SourceRange struct { file: string, line: number, column: number, endLine: number, endColumn: number }
type Diagnostic struct { severity: Severity, message: string, range: SourceRange }
type SourceFile struct { name: string, text: string }
type TokenKind enum { word, string, punct, eof }
type Token struct { kind: TokenKind, text: string, range: SourceRange }
// The lexer returns a list of Token; shown as its first item and its length.
type Tokens struct { first: Token, count: number }
type ProjectDecl struct { name: string, description: string, range: SourceRange }
// language/Ast.ts File: the project line and a list of items (types, catalogs, resources, diagrams), shown as a count.
type Ast struct { project: ProjectDecl, itemCount: number }
type BoundDiagram struct { key: string, name: string, owner: string, nodeCount: number, linkCount: number }
// language/Binder.ts Bound: lists of resources, types and diagrams; the first diagram and the lengths are shown.
type BoundModel struct { firstDiagram: BoundDiagram, resourceCount: number, typeCount: number, diagramCount: number }
// input_object is written input-object in the code.
type ResourceKind enum { database, repository, artifact, user, input_object, component, text, configuration, directory, library }
type ProjectDto struct { name: string, description: string, createdAt: string, updatedAt: string }
// domain/Workspace.ts: it also holds types, resources and diagrams, shown as counts.
type WorkspaceModel struct { project: ProjectDto, exceptionCount: number, resourceCount: number, diagramCount: number }
// domain/WorkspaceSnapshot.ts: the plain data a Workspace saves and restores.
type Snapshot struct { schemaVersion: number, project: ProjectDto, resourceCount: number, diagramCount: number }
// domain/WorkspaceSnapshot.ts ResourceDto; a component also has a ComponentDto with its ports and diagram.
type Dto struct { id: string, kind: ResourceKind, name: string, typeId: string, note: string }
// Not a TypeScript type: one call to a Workspace method, such as addPort, with its argument.
type Command struct { method: string, argument: string }
type Size struct { width: number, height: number }
type Box struct { x: number, y: number, width: number, height: number }
type Point struct { x: number, y: number }
// layout/LayoutGraph.ts LinkRoute: ELK's points from start to end, shown as the two ends.
type LinkRoute struct { start: Point, end: Point, label: Box }
// layout/LayoutGraph.ts LayoutResult: a Box per node id and a LinkRoute per link id, shown as one of each.
type Layout struct { box: Box, route: LinkRoute }
type LayoutNodeKind enum { placement, box, diamond, frame, port }
type LayoutPin enum { first, last }
// A frame's children and a node's ports are left out.
type LayoutNode struct { id: string, kind: LayoutNodeKind, size: Size, layer: LayoutPin }
type LayoutEdge struct { id: string, source: string, target: string, label: Size }
// layout/LayoutGraph.ts: lists of nodes and edges, shown as one of each.
type LayoutGraph struct { node: LayoutNode, edge: LayoutEdge }

exception DomainError note "Thrown by a Workspace edit that breaks a rule, such as a link from a node to itself, a type still in use or a read-only view"
exception PersistenceError note "Thrown when saved or imported data cannot be read: not valid JSON, an unsupported schemaVersion, or data that is corrupt, such as an unknown id or duplicate id"

user Developer "Developer"
user Llm "LLM" note "Writes the DSL text"
database LocalStorage "localStorage" note "Local-first, no backend"
artifact Saved "Saved workspace" : WorkspaceModel format "JSON" note "schemaVersion bumps need a migration"
artifact WorkspaceKey "flow.workspace" : WorkspaceModel format "JSON" note "The canvas editor's key"
artifact ProjectKey "flow-dsl.project" : SourceFile format "JSON" example "{ \\"files\\": [{ \\"name\\": \\"main.flow\\" }] }"
artifact LegacyKey "flow-dsl.source" : string note "One text, before projects had files; loads as main.flow"
artifact DamagedKey "flow-dsl.project.damaged" : string note "Copy of a saved project that could not be read"
artifact StarterText "starter.ts" : SourceFile format "DSL" note "This very text, for a first visit and New project"
text Legend "Dashed links name no port"

// ---------------------------------------------------------------- the two apps

// The canvas editor (editor/src/)
component CanvasEditor "Canvas editor" {
  in edits : string
  out snapshot : WorkspaceModel
  note "editor/src/: nested diagrams drawn by hand"
  inside {
    use ViewLayer
    use DomainLayer
    use PersistenceLayer
    frame Core "Layers may only point downward" contains ViewLayer, DomainLayer, PersistenceLayer
    self.edits -> ViewLayer.edits
    ViewLayer.commands -> DomainLayer.commands "commands, useStore"
    PersistenceLayer.restored -> DomainLayer.restored "restore"
    DomainLayer.snapshot -> PersistenceLayer.snapshot "toSnapshot"
    DomainLayer.snapshot -> self.snapshot
  }
}

component ViewLayer "React view" {
  in edits : string
  out commands : Command
  note "editor/src/view: React Flow draws one Level at a time"
  inside {
    box CanvasView "CanvasView (React Flow)"
    box Projector "DiagramProjector: Level to nodes"
    box Menu "MenuModel (pure): context menu"
    box PortEdit "portEdit (pure): ports"
    diamond Lost "Anything lost? (DeletePolicy)"
    box Confirm "ConfirmDialog"
    box Panels "Inspector and Sidebar"
    self.edits -> CanvasView "pointer, keys"
    Projector -> CanvasView "nodes, edges"
    CanvasView -> Menu "right click"
    CanvasView -> PortEdit "drag a port"
    Menu -> Lost "Delete"
    Lost -> Confirm "yes"
    Lost -> self.commands "no: delete now"
    Confirm -> self.commands "confirmed"
    PortEdit -> self.commands "add, rename, reorder"
    Panels -> self.commands "rename, notes, types"
  }
}

component DomainLayer "Domain (no React)" {
  in commands : Command
  in restored : WorkspaceModel
  out snapshot : WorkspaceModel
  decision "The domain knows nothing of React or storage; ESLint enforces it"
  inside {
    use Workspace
    use History
    use Navigator
    self.commands -> Workspace.commands
    self.restored -> Workspace.restore "loaded or imported"
    Workspace.snapshot -> self.snapshot
    Workspace.captured -> History.captured "capture() per change"
    History.replaced -> Workspace.replace "undo, redo"
    Workspace.diagrams -> Navigator.diagrams
    Navigator.path -> History.path "level kept in a step"
  }
}

component PersistenceLayer "Persistence" {
  in snapshot : WorkspaceModel
  out restored : WorkspaceModel
  note "editor/src/persistence: no React"
  inside {
    use AutoSaver
    use WorkspaceLoader
    use LocalStorageRepository
    use ProjectFiles
    use LocalStorage
    self.snapshot -> AutoSaver.changed "every change"
    self.snapshot -> ProjectFiles.snapshot "Save project file"
    AutoSaver.save -> LocalStorageRepository.save "debounced"
    LocalStorageRepository.loaded -> WorkspaceLoader.raw "at start"
    LocalStorageRepository -> LocalStorage
    WorkspaceLoader.workspace -> self.restored
    ProjectFiles.restored -> self.restored "Open project file"
  }
}

// The DSL app (dsl/)
component DslApp "DSL app" {
  in typing : SourceFile
  out chart : Layout
  decision "The text is the only source of the diagram; the chart is read-only"
  note "dsl/src: language, domain, layout, app, view"
  inside {
    use EditorPane
    use Chrome
    use LiveProject
    use ProjectStorage
    use TextFiles
    use StarterText
    use LayoutScheduler
    use ReadOnlyCanvas
    self.typing -> EditorPane.typing
    EditorPane.files -> LiveProject.files
    Chrome.files -> LiveProject.files "New file, rename, delete, New project"
    StarterText -> LiveProject.files "first visit, New project"
    ProjectStorage.loaded -> LiveProject.files "saved project"
    LiveProject.saved -> ProjectStorage.files "autosave after 500 ms"
    LiveProject.saved -> TextFiles.download "Export"
    TextFiles.picked -> LiveProject.files "Import"
    LiveProject.problems -> EditorPane.problems "markers"
    LiveProject.problems -> Chrome.problems "problems list"
    LiveProject.workspace -> LayoutScheduler.workspace
    LiveProject.workspace -> ReadOnlyCanvas.workspace
    LayoutScheduler.layout -> ReadOnlyCanvas.layout
    ReadOnlyCanvas.sizes -> LayoutScheduler.sizes "measured"
    LayoutScheduler.layout -> self.chart
  }
}

// ---------------------------------------------------------------- dsl/src/view

component EditorPane "Editor pane" {
  in typing : SourceFile
  in problems : Diagnostic multiple optional
  out files : SourceFile
  note "Monaco, one model per file"
  inside {
    box Monaco "Monaco editor (bundled, lazy)"
    box Models "One text model per file"
    box Language "FlowLanguage: highlighting"
    box Markers "MarkerAdapter: Diagnostic to marker"
    box Bridge "EditorBridge.reveal"
    box Tabs "FileTabs: open a file"
    self.typing -> Monaco "keys"
    Language -> Monaco "tokens"
    Tabs -> Models "show the file's model"
    Monaco -> Models "onDidChangeContent"
    Models -> self.files "setText"
    self.problems -> Markers
    Markers -> Monaco "setModelMarkers"
    Bridge -> Monaco "move the cursor"
  }
}

component Chrome "Toolbars and tabs" {
  in problems : Diagnostic multiple optional
  out files : SourceFile
  note "dsl/src/view: everything around the editor and the chart"
  inside {
    box ProjectBar "ProjectBar: New project, Import, Export"
    box FileTabs "FileTabs: add, rename, delete"
    box Problems "DiagnosticsPanel"
    box Levels "DiagramTabs and Breadcrumb"
    box Notices "NotificationBar"
    self.problems -> Problems
    Problems -> FileTabs "open the file with the error"
    FileTabs -> self.files "file list changed"
    ProjectBar -> self.files "New project"
  }
}

component ReadOnlyCanvas "ReadOnlyCanvas" {
  in workspace : WorkspaceModel
  in layout : Layout
  out sizes : Size
  decision "Nothing here can be moved, connected or deleted; only selected and opened"
  inside {
    use Navigator
    use DiagramProjector
    use PlacementNode
    use LinkEdge
    use ResourceInfoPanel
    box Flow "React Flow (read-only)"
    box Measure "onNodesChange: dimensions"
    self.workspace -> Navigator.diagrams "current Level"
    Navigator.current -> DiagramProjector.diagram
    self.layout -> DiagramProjector.layout
    DiagramProjector.nodes -> PlacementNode.node
    DiagramProjector.edges -> LinkEdge.edge
    PlacementNode.rendered -> Flow
    LinkEdge.rendered -> Flow
    Flow -> Measure "node size"
    Flow -> ResourceInfoPanel.selection "click"
    Measure -> self.sizes "NodeSizes.report"
  }
}

component DiagramProjector "DiagramProjector" {
  in diagram : Dto
  in layout : Layout
  out nodes : Dto
  out edges : Dto
  note "Ids are shared with the domain, so React Flow events map back to model objects"
  inside {
    box ToNodes "toNodes: placements, shapes, ports"
    box Copies "portCopies: a port node per link"
    box Portless "isPortless: side handles"
    box Merger "LinkMerger: one line for parallel links"
    box Back "A back link loops under its nodes"
    self.diagram -> ToNodes
    self.layout -> ToNodes "x, y, size"
    Copies -> ToNodes
    ToNodes -> self.nodes "unplaced ones stay hidden"
    self.diagram -> Portless
    Portless -> Merger
    Merger -> Back
    self.layout -> Back "which layer is first"
    Back -> self.edges
  }
}

component PlacementNode "PlacementNode" {
  in node : Dto
  out rendered : Dto
  inside {
    box Icon "resourceIcons: by kind"
    box Name "displayName"
    box Preview "memberPreview, configPreview"
    diamond HasInside "hasContents?"
    box Open "Open component button"
    self.node -> Icon
    self.node -> Name
    self.node -> Preview "members, entries"
    self.node -> HasInside
    HasInside -> Open "yes"
    Icon -> self.rendered
    Name -> self.rendered
    Preview -> self.rendered
    Open -> self.rendered
  }
}

component LinkEdge "LinkEdge" {
  in edge : Dto
  out rendered : Dto
  inside {
    box Path "linkPath: curve, or a loop for a back link"
    box Label "link-label, portalled above every line"
    box Dashed "Dashed when it names no port"
    self.edge -> Path
    self.edge -> Dashed
    Path -> Label "midpoint"
    Path -> self.rendered
    Dashed -> self.rendered
    Label -> self.rendered
  }
}

component ResourceInfoPanel "ResourceInfoPanel" {
  in selection : Dto
  note "Opens 300 ms after a click; the empty chart closes it"
  inside {
    box Info "resourceInfo: lines for the kind"
    box PortLines "Ports with their types"
    box NoteLines "Annotations, open or done"
    box MemberLines "Members and entries"
    self.selection -> Info
    Info -> PortLines "component"
    Info -> NoteLines
    Info -> MemberLines "library, directory, configuration"
  }
}

// ---------------------------------------------------------------- dsl/src/app

component LiveProject "LiveProject" {
  in files : SourceFile multiple
  out workspace : WorkspaceModel
  out problems : Diagnostic
  out saved : SourceFile
  assumption "The last good Workspace stays on screen while the text has an error"
  inside {
    use CompileProject
    box Files "Files with stable ids"
    diamond Errors "Any error?"
    box Swap "onSwap: Navigator.reconcile"
    box Shown "The shown Workspace"
    self.files -> Files "setText, add, rename"
    Files -> CompileProject.files "recompile"
    Files -> self.saved "ProjectStorage.save"
    CompileProject.workspace -> Errors "null on an error"
    CompileProject.problems -> self.problems
    Errors -> Swap "no"
    Swap -> Shown "a new Workspace"
    Shown -> self.workspace
  }
}

component ProjectStorage "ProjectStorage" {
  in files : SourceFile
  out loaded : SourceFile
  todo "Warn before a save fails on a full disk" done
  inside {
    use ProjectKey
    use LegacyKey
    use DamagedKey
    box Debounce "Wait for a pause (SAVE_DELAY_MS)"
    box Write "setItem, one JSON text"
    diamond Failed "Write failed?"
    box Notify "Notifier.post, persistent"
    box Load "load: read and parse"
    self.files -> Debounce "save"
    Debounce -> Write "500 ms later"
    Write -> ProjectKey "setItem"
    Write -> Failed
    Failed -> Notify "yes: an unsaved edit is lost on reload"
    ProjectKey -> Load "getItem"
    LegacyKey -> Load "only when there is no project"
    Load -> DamagedKey "unreadable: copy it first"
    Load -> self.loaded "files in order"
  }
}

component TextFiles "TextFiles" {
  in download : SourceFile multiple
  out picked : SourceFile
  note "Download and upload, not the File System Access API, so every browser works"
  inside {
    box Download "Blob and an object URL, a.click()"
    box Revoke "Revoke the URL after 10 s"
    box Pick "input type=file, multiple"
    diamond Dismissed "Picker dismissed?"
    box Read "file.text() for each file"
    self.download -> Download
    Download -> Revoke "Safari and Firefox need the delay"
    Pick -> Dismissed
    Dismissed -> Read "no"
    Dismissed -> self.picked "yes: an empty list"
    Read -> self.picked
  }
}

// ---------------------------------------------------------------- dsl/src/language

component CompileProject "compileProject" {
  in files : SourceFile multiple
  out workspace : WorkspaceModel
  out problems : Diagnostic
  decision "A stage runs only when the stages before it found no error; it never throws"
  inside {
    use Lexer
    use Parser
    use Binder
    use Compiler
    use ScopedIdGenerator
    box Merge "merge: join the items, one project line"
    self.files -> Lexer.source "each file"
    Lexer.tokens -> Parser.tokens
    Parser.ast -> Merge "one Ast per file"
    Merge -> Binder.ast
    Merge -> Compiler.ast
    Binder.bound -> Compiler.bound
    ScopedIdGenerator.ids -> Compiler.ids
    Compiler.workspace -> self.workspace
    Lexer.problems -> self.problems
    Parser.problems -> self.problems
    Merge -> self.problems "a second project line"
    Binder.problems -> self.problems
    Compiler.problems -> self.problems
  }
}

component Lexer {
  in source : SourceFile
  out tokens : Tokens
  out problems : Diagnostic
  note "Ends with an eof token"
  inside {
    box Trivia "skipTrivia: spaces, // and /* */"
    diamond Next "Next character?"
    box Word "Word, also input-object and edge-case"
    box Str "String: quoted or triple quoted"
    box Punct "Punctuation { } [ ] , : | ? = ."
    self.source -> Trivia "line and column kept"
    Trivia -> Next
    Next -> Word "letter or _"
    Next -> Str "a quote"
    Next -> Punct "a symbol"
    Next -> self.problems "unknown character"
    Str -> self.problems "no closing quote"
    Word -> self.tokens
    Str -> self.tokens
    Punct -> self.tokens
  }
}

component Parser "Parser" {
  in tokens : Tokens
  out ast : Ast
  out problems : Diagnostic
  note "Recovers per statement"
  inside {
    box Item "item: type, catalog, diagram or resource"
    box TypeDecl "type: enum, struct or plain"
    box ResourceDecl "resource: kind, name, label, attributes"
    box ComponentBody "ports, listings, var, inside"
    box DiagramBody "use, box, frame, on, link"
    box Recover "Skip to the next item word"
    self.tokens -> Item
    Item -> TypeDecl "type"
    Item -> ResourceDecl "a kind word"
    Item -> DiagramBody "diagram"
    ResourceDecl -> ComponentBody "component"
    ComponentBody -> DiagramBody "inside { }"
    Item -> Recover "unexpected token"
    Recover -> Item "resume"
    Recover -> self.problems
    TypeDecl -> self.ast
    ResourceDecl -> self.ast
    DiagramBody -> self.ast
  }
}

component Binder {
  in ast : Ast
  out bound : BoundModel
  out problems : Diagnostic
  note "Resolves names, handles and frames"
  inside {
    box Collect "collectTypes, collectResources"
    box Attrs "checkResource: attributes the kind accepts"
    box Scopes "One Scope per component: its handles by role"
    box Resolve "bindDiagram: nodes, handles, frames"
    diamond Direction "Link ends allowed here?"
    self.ast -> Collect
    Collect -> Attrs
    Attrs -> Scopes
    Scopes -> Resolve "outer and self lookups"
    Resolve -> Direction
    Direction -> self.bound "yes"
    Direction -> self.problems "no"
    Collect -> self.problems "name declared twice"
    Attrs -> self.problems "attribute not for this kind"
  }
}

component Compiler {
  in bound : BoundModel
  in ast : Ast
  in ids : string
  out workspace : WorkspaceModel
  out problems : Diagnostic
  inside {
    use Workspace
    box Scope "setScope: ids from names"
    box Types "compileTypes"
    box Resources "compileResource: attributes, entries, members"
    box Components "compileComponent: ports, side channels, vars"
    box Diagrams "Nodes, links, annotations"
    box Guard "guard: a DomainError becomes a diagnostic"
    self.ids -> Scope
    self.ast -> Resources "declaration order"
    self.bound -> Types
    Types -> Resources
    Resources -> Components
    Components -> Diagrams
    Scope -> Workspace.commands "stable ids"
    Resources -> Workspace.commands "addResource"
    Components -> Workspace.commands "addPort, addException"
    Diagrams -> Workspace.commands "addPlacement, connect"
    Workspace.DomainError -> Guard
    Guard -> self.problems "at the statement"
    Workspace.snapshot -> self.workspace
  }
}

component ScopedIdGenerator "ScopedIdGenerator" {
  out ids : string
  note "The same text always gives the same ids, so an edit keeps the ids it did not touch"
  inside {
    box Scope "setScope('res:Auth')"
    box Counts "Count per scope, kept across scopes"
    box Next "next: the scope, then scope#2"
    Scope -> Counts
    Counts -> Next
    Next -> self.ids
  }
}

// ---------------------------------------------------------------- dsl/src/layout

component LayoutScheduler "LayoutScheduler" {
  in workspace : WorkspaceModel
  in sizes : Size
  out layout : Layout
  note "Debounced; stale results are dropped. ELK runs in a worker"
  inside {
    use NodeSizes
    use LayoutGraphBuilder
    use ElkLayoutEngine
    box Debounce "request: wait 200 ms (LAYOUT_DELAY_MS)"
    diamond Latest "Still the latest request?"
    box Dropped "Result dropped"
    box Results "Results kept per diagram"
    self.workspace -> Debounce "current Level"
    self.sizes -> NodeSizes.report
    NodeSizes.changed -> Debounce "a node needs more room"
    Debounce -> LayoutGraphBuilder.diagram
    NodeSizes.sizes -> LayoutGraphBuilder.sizes
    LayoutGraphBuilder.graph -> ElkLayoutEngine.graph
    ElkLayoutEngine.layout -> Latest
    Latest -> Results "yes"
    Latest -> Dropped "no"
    Results -> self.layout "going back shows a level at once"
  }
}

component LayoutGraphBuilder "LayoutGraphBuilder" {
  in diagram : Dto
  in sizes : Size
  out graph : LayoutGraph
  inside {
    box Nodes "Placements, shapes, port nodes, in diagram order"
    box Copies "portCopies"
    box Layers "Inputs in the first layer, outputs in the last"
    box Frames "Frame children"
    box Labels "labelSize from the text length"
    self.diagram -> Nodes
    self.sizes -> Nodes "sizeOf"
    Nodes -> Copies
    Copies -> Layers
    Layers -> Frames
    self.diagram -> Labels "link labels"
    Frames -> self.graph
    Labels -> self.graph
  }
}

component ElkLayoutEngine "ElkLayoutEngine" {
  in graph : LayoutGraph
  out layout : Layout
  assumption "Equal input gives equal output: the text order breaks ties"
  inside {
    box Options "layered, RIGHT, model order, DFS cycle breaking"
    box Convert "toElk: nodes, edges, a label as a layer"
    box Worker "ELK in a web worker"
    box Collect "collect: absolute boxes"
    self.graph -> Convert
    Options -> Worker "layoutOptions"
    Convert -> Worker "ElkNode"
    Worker -> Collect
    Collect -> self.layout
  }
}

component NodeSizes "NodeSizes" {
  in report : Size
  out sizes : Size
  out changed : Size
  inside {
    box Defaults "DEFAULT_SIZES by kind"
    box Measured "Map from id to measured size"
    diamond Same "Same rounded size?"
    self.report -> Same
    Same -> Measured "no"
    Measured -> self.changed "notify"
    Measured -> self.sizes "sizeOf"
    Defaults -> self.sizes "until measured"
  }
}

// ---------------------------------------------------------------- src/domain (both apps; dsl/ keeps a diverged copy)

component Workspace {
  in commands : Command
  in restore : WorkspaceModel multiple
  in replace : Snapshot
  out snapshot : WorkspaceModel
  out captured : Snapshot
  out diagrams : Dto
  throws DomainError
  note "Every edit goes through a Workspace method, which enforces the rules"
  inside {
    use DiagramModel
    use ResourceModel
    use ResourceRegistry
    use Catalog
    use WorkspaceSnapshotMapper
    diamond Locked "Read-only view open? (EditLock)"
    self.commands -> Locked
    Locked -> self.DomainError "yes"
    Locked -> DiagramModel.edit "no"
    Locked -> ResourceModel.edit "no"
    Locked -> Catalog.edit "no"
    ResourceModel.created -> ResourceRegistry.add
    ResourceRegistry.lookup -> DiagramModel.lookup "a resource by id"
    DiagramModel.dto -> WorkspaceSnapshotMapper.parts
    DiagramModel.dto -> self.diagrams
    ResourceRegistry.all -> WorkspaceSnapshotMapper.parts
    Catalog.entries -> WorkspaceSnapshotMapper.parts
    self.restore -> WorkspaceSnapshotMapper.restore
    self.replace -> WorkspaceSnapshotMapper.restore "undo, redo"
    WorkspaceSnapshotMapper.rebuilt -> ResourceRegistry.add "buildResource"
    WorkspaceSnapshotMapper.rebuilt -> DiagramModel.restore "buildDiagram"
    WorkspaceSnapshotMapper.snapshot -> self.snapshot
    WorkspaceSnapshotMapper.captured -> self.captured
  }
}

component DiagramModel "Diagram" {
  in edit : Command
  in lookup : Dto
  in restore : Dto multiple
  out dto : Dto
  throws DomainError
  inside {
    use Placement
    use LinkModel
    use LinkRules
    diamond Cycle "Would a component contain itself?"
    diamond Valid "Both ends valid?"
    box Shapes "Shape: box, diamond, frame"
    self.edit -> Cycle "place a resource"
    Cycle -> Placement.create "no"
    Cycle -> self.DomainError "yes"
    self.edit -> LinkRules.link "connect"
    self.lookup -> LinkRules.handles
    LinkRules.verdict -> Valid
    Valid -> LinkModel.create "yes"
    Valid -> self.DomainError "INVALID_PORT"
    self.edit -> Shapes
    self.restore -> Placement.create "buildDiagram"
    self.restore -> LinkModel.create
    Placement.dto -> self.dto
    LinkModel.dto -> self.dto
    Shapes -> self.dto
  }
}

component Placement {
  in create : Command multiple
  out dto : Dto
  decision "Name and ports live on the Resource, so a Placement has none of its own"
  inside {
    box Ref "resourceId: one shared Resource"
    box Bounds "NodeBounds: position and size"
    self.create -> Ref
    self.create -> Bounds
    Ref -> self.dto
    Bounds -> self.dto
  }
}

component LinkModel "Link" {
  in create : Command multiple
  out dto : Dto
  inside {
    box Ends "sourceId and targetId, fixed"
    box Handles "The output and the input it joins"
    box Waypoints "Bend points; empty is the automatic curve"
    self.create -> Ends "a Link never leaves its Diagram"
    self.create -> Handles
    self.create -> Waypoints
    Ends -> self.dto
    Handles -> self.dto
    Waypoints -> self.dto
  }
}

component LinkRules {
  in link : Command
  in handles : Dto
  out verdict : string
  inside {
    diamond Source "Source handle allowed?"
    diamond Target "Target handle allowed?"
    self.handles -> Source "checkLink"
    self.link -> Source
    Source -> Target "yes"
    Source -> self.verdict "INVALID_PORT"
    Target -> self.verdict "null when valid"
  }
}

component ResourceModel "Resource" note "Ten kinds: user, database, component, ..." {
  in edit : Command
  out created : Dto
  throws DomainError
  inside {
    use ComponentDefinition
    box Kind "kind: user, database, component, ..."
    diamond Fits "Does the kind allow it?"
    box Extras "note, format, example, remote, path"
    box Members "contains: directory and library"
    self.edit -> Kind "create or change"
    Kind -> Fits
    Fits -> Extras "yes"
    Fits -> Members "directory, library"
    Fits -> ComponentDefinition.create "component"
    Fits -> self.DomainError "no"
    Extras -> self.created
    Members -> self.created
    ComponentDefinition.dto -> self.created
  }
}

component ComponentDefinition {
  in create : Command
  out dto : Dto
  inside {
    use DiagramModel as Level
    box Ports "Ports: in and out"
    box SideChannels "throws, logs, env"
    box Variables "LocalVariable"
    box Entries "ConfigEntry, read-only inside"
    self.create -> Ports
    self.create -> SideChannels
    self.create -> Variables
    self.create -> Entries
    self.create -> Level.edit "its own Level"
    Ports -> self.dto
    SideChannels -> self.dto
    Variables -> self.dto
    Entries -> self.dto
    Level.dto -> self.dto
  }
}

component ResourceRegistry {
  in add : Dto multiple
  out lookup : Dto
  out all : Dto
  inside {
    box Map "Map from id to Resource, in insertion order"
    self.add -> Map "no notification: only Workspace changes membership"
    Map -> self.lookup "get"
    Map -> self.all "all, byKind"
  }
}

component Catalog "Catalogs" {
  in edit : Command
  out entries : Dto
  inside {
    box Types "DataType"
    box Exceptions "ExceptionType"
    box LogChannels "LogChannel"
    box EnvVars "EnvironmentVariable"
    self.edit -> Types "add, rename, remove"
    self.edit -> Exceptions
    self.edit -> LogChannels
    self.edit -> EnvVars
    Types -> self.entries
    Exceptions -> self.entries
    LogChannels -> self.entries
    EnvVars -> self.entries
  }
}

component WorkspaceSnapshotMapper "WorkspaceSnapshotMapper" {
  in parts : Dto multiple
  in restore : WorkspaceModel multiple
  out snapshot : WorkspaceModel
  out captured : Snapshot
  out rebuilt : Dto
  inside {
    box ToDto "diagramToDto, resourceToDto"
    box Version "Stamp the schemaVersion"
    box Json "JSON text for History"
    box Build "buildDiagram, buildResource"
    self.parts -> ToDto
    ToDto -> Version
    Version -> self.snapshot
    Version -> Json
    Json -> self.captured "capture()"
    self.restore -> Build
    Build -> self.rebuilt
  }
}

component Navigator {
  in diagrams : Dto
  out path : string
  out current : Dto
  note "Which Level is shown"
  inside {
    box Path "Placement ids from the top Diagram"
    box Forward "Placement ids to re-enter after going out"
    diamond Exists "Does the Level still exist?"
    box Reconcile "reconcile: nearest Level that remains"
    self.diagrams -> Exists "text or content changed"
    Exists -> Path "yes"
    Exists -> Reconcile "no"
    Reconcile -> Path
    Path -> Forward "going out of a component"
    Path -> self.path
    Path -> self.current
  }
}

component History "History" {
  in captured : Snapshot
  in path : string
  out replaced : Snapshot
  note "Undo and redo"
  assumption "A user action that changes several things is one undo step"
  inside {
    diamond Changed "Differs from the last snapshot?"
    box UndoStack "Undo stack, at most 100"
    box RedoStack "Redo stack"
    self.captured -> Changed
    self.path -> UndoStack "the Level to return to"
    Changed -> UndoStack "yes"
    UndoStack -> RedoStack "undo moves a step"
    UndoStack -> self.replaced "restore"
    RedoStack -> self.replaced "redo"
  }
}

library DomainLib "src/domain" contains Workspace, DiagramModel, Placement, LinkModel, LinkRules, ResourceModel, ComponentDefinition, ResourceRegistry, Catalog, WorkspaceSnapshotMapper, Navigator, History

// ---------------------------------------------------------------- src/persistence

component WorkspaceLoader {
  in raw : Snapshot
  out workspace : WorkspaceModel
  out canSave : boolean
  inside {
    use WorkspaceSerializer
    diamond Found "Anything stored?"
    box Empty "A new, empty Workspace"
    box Keep "Keep what is stored: canSave is false"
    box Notice "Notifier.post"
    self.raw -> Found
    Found -> Empty "no"
    Found -> WorkspaceSerializer.raw "yes"
    WorkspaceSerializer.workspace -> self.workspace
    Empty -> self.workspace
    WorkspaceSerializer.PersistenceError -> Keep "unreadable"
    Keep -> Notice
    Keep -> self.canSave "false"
  }
}

component WorkspaceSerializer {
  in raw : Snapshot
  in model : WorkspaceModel
  out workspace : WorkspaceModel
  out json : Snapshot
  throws PersistenceError
  inside {
    use SnapshotMigrator
    box Parsers "Parse each part strictly"
    box Checks "checkLink, checkStructs, findCycle"
    box ToJson "toSnapshot"
    self.raw -> SnapshotMigrator.raw
    SnapshotMigrator.migrated -> Parsers
    SnapshotMigrator.PersistenceError -> self.PersistenceError
    Parsers -> Checks
    Checks -> self.workspace "restore"
    Checks -> self.PersistenceError "corrupt"
    self.model -> ToJson
    ToJson -> self.json
  }
}

component AutoSaver {
  in changed : WorkspaceModel
  out save : Snapshot
  throws PersistenceError
  edge-case "A failed save is retried on the next change; the user is told"
  inside {
    use WorkspaceSerializer
    box Debounce "Wait 500 ms for a pause"
    box MaxWait "At most 900 ms while typing goes on"
    self.changed -> Debounce
    self.changed -> MaxWait
    Debounce -> WorkspaceSerializer.model "quiet"
    MaxWait -> WorkspaceSerializer.model "forced"
    WorkspaceSerializer.json -> self.save
    WorkspaceSerializer.PersistenceError -> self.PersistenceError
  }
}

component SnapshotMigrator "SnapshotMigrator" note "Older saves must still load" {
  in raw : Snapshot
  out migrated : Snapshot
  throws PersistenceError
  inside {
    diamond Version "schemaVersion?"
    box From16 "16 to 17"
    box From17 "17 to 18"
    box Current "Already current"
    self.raw -> Version
    Version -> From16 "16"
    Version -> From17 "17"
    Version -> Current "18"
    Version -> self.PersistenceError "any other"
    From16 -> From17
    From17 -> self.migrated
    Current -> self.migrated
  }
}

component LocalStorageRepository "LocalStorageRepository" {
  in save : Snapshot
  out loaded : Snapshot
  throws PersistenceError
  inside {
    use WorkspaceKey
    box SetItem "setItem(JSON)"
    box GetItem "getItem, then JSON.parse"
    self.save -> SetItem
    SetItem -> WorkspaceKey
    SetItem -> self.PersistenceError "blocked or full"
    WorkspaceKey -> GetItem
    GetItem -> self.loaded "null when nothing is stored"
    GetItem -> self.PersistenceError "not JSON"
  }
}

component ProjectFiles {
  in snapshot : WorkspaceModel
  out restored : WorkspaceModel
  note "Save, Save As and Open for a project file"
  inside {
    use WorkspaceSerializer
    box Saver "ProjectFileSaver: picker or download"
    box Transfer "FileTransfer: Blob and file input"
    box Replace "Replace the content; History starts over"
    self.snapshot -> WorkspaceSerializer.model
    WorkspaceSerializer.json -> Saver
    Saver -> Transfer "write"
    Transfer -> WorkspaceSerializer.raw "read"
    WorkspaceSerializer.workspace -> Replace
    Replace -> self.restored
  }
}

// ---------------------------------------------------------------- the diagrams shown first

diagram Main {
  Developer -> CanvasEditor.edits "draws"
  Llm -> DslApp.typing "writes DSL text"
  CanvasEditor.snapshot -> Saved
  CanvasEditor -> LocalStorage "autosave"
  DslApp -> LocalStorage "autosave"
  ProjectKey -> LocalStorage
  WorkspaceKey -> LocalStorage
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
  Workspace.snapshot -> AutoSaver.changed "changes"
  AutoSaver.save -> LocalStorageRepository.save "debounced save"
  LocalStorageRepository -> LocalStorage
  LocalStorageRepository.loaded -> WorkspaceLoader.raw "load"
  on SnapshotMigrator edge-case "Missing fields load as empty"
}
`

// Unit tests of the components above. dsl/scripts/gen-tests.mjs writes the real list; this stub shows the form.
const TESTS_STARTER = `// Generated by dsl/scripts/gen-tests.mjs; do not edit by hand
tests Lexer "src/language/Lexer.test.ts" {
  "splits words and punctuation, ignoring whitespace and newlines" note "Words, punctuation and their positions",
  "keeps input-object and edge-case as single words and leaves other hyphens to the arrow"
}
`

// One view per Playwright test: only the components that test exercises, with its links numbered from start to end.
const E2E_STARTER = `// Hand-written e2e views, one per Playwright test
diagram "typing new text redraws the chart" e2e file "e2e/chart.spec.ts" {
  Llm -> EditorPane.typing "types DSL text"
  EditorPane.files -> CompileProject.files "text changed"
  CompileProject.workspace -> ReadOnlyCanvas.workspace "chart redraws"
}
`

// The files of a new project: the starter text, its unit tests and its end-to-end views.
export const STARTER_FILES: readonly SourceFile[] = [
  { name: DEFAULT_FILE, text: STARTER },
  { name: 'tests.flow', text: TESTS_STARTER },
  { name: 'e2e.flow', text: E2E_STARTER },
]
