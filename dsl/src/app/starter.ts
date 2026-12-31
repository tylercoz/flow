import type { SourceFile } from '../language/compileSource'
import { DEFAULT_FILE } from './fileNames'
import { TESTS_STARTER } from './starterTests'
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

// One view per Playwright test: only the components that test exercises, with its links numbered from start to end.
// The view name is the test title and the file is its spec; src/app/e2eViews.test.ts fails when a test has no view or a view has no test.
const E2E_STARTER = `// Hand-written e2e views, one per Playwright test (dsl/e2e/*.spec.ts), in spec order.
// A view shows only what its test uses, from the user's action to what the test asserts.

// ---------------------------------------------------------------- e2e/catalog.spec.ts

text Asserts01 "Asserts: Role lists admin and member and its use on Auth; User lists its fields; NotFound says Note: none; searching member leaves one entry"
diagram "the Types panel lists enum values, struct fields and exceptions with their note" e2e file "e2e/catalog.spec.ts" {
  Llm -> EditorPane.typing "writes types Role and User, exception NotFound and component Auth"
  EditorPane.files -> CompileProject.files "text changed"
  box TypesList "Types panel: Role, User, NotFound"
  box TypesSearch "Search box"
  CompileProject -> TypesList "Developer clicks Types: enum values, struct fields, who throws NotFound"
  TypesList -> TypesSearch "types member: one entry is left"
  use Asserts01
}

text Asserts02 "Asserts: the NotFound entry shows Note: No such row"
diagram "a note written on an exception shows in the Types panel" e2e file "e2e/catalog.spec.ts" {
  Llm -> EditorPane.typing "adds note No such row to exception NotFound"
  EditorPane.files -> CompileProject.files "text changed"
  box NotFoundEntry "Types panel: NotFound"
  CompileProject -> NotFoundEntry "Developer clicks Types"
  use Asserts02
}

text Asserts03 "Asserts: the Types panel shows and the info panel is gone, so only one panel shows"
diagram "a type name in the info panel opens the Types panel at that entry, and only one panel shows" e2e file "e2e/catalog.spec.ts" {
  Developer -> ReadOnlyCanvas "clicks Auth"
  ReadOnlyCanvas -> ResourceInfoPanel.selection "info panel opens"
  box ThrowsLink "NotFound, a type name in the info panel"
  box TypesAtEntry "Types panel, at the NotFound entry"
  ResourceInfoPanel -> ThrowsLink "lists what Auth throws"
  ThrowsLink -> TypesAtEntry "clicks NotFound: the Types panel opens and the info panel closes"
  use Asserts03
}

text Asserts04 "Asserts: the link is underlined, has no border, and jumps to its entry"
diagram "a type name inside the Types panel is an underlined text link that jumps to its entry" e2e file "e2e/catalog.spec.ts" {
  Developer -> Chrome "clicks Types"
  box TypesFound "Types panel, search member: only Role is left"
  box UserEntry "User entry"
  box RoleEntry "Role entry"
  Chrome -> TypesFound "panel opens; searches member"
  TypesFound -> UserEntry "clicks the underlined link User: search clears, User scrolls into view"
  UserEntry -> RoleEntry "clicks the field type Role: Role scrolls into view"
  use Asserts04
}

// ---------------------------------------------------------------- e2e/chart.spec.ts

text Asserts05 "Asserts: Developer, Canvas editor and localStorage are drawn, Developer is left of Canvas editor, and No problems shows"
diagram "the starter text draws a laid-out chart and no problems" e2e file "e2e/chart.spec.ts" {
  Developer -> StarterText "opens Flow for the first time"
  StarterText -> LiveProject.files "the starter text is loaded"
  LiveProject.workspace -> LayoutScheduler.workspace "the text compiles"
  LayoutScheduler.layout -> ReadOnlyCanvas.layout "boxes get a place, links run left to right"
  LiveProject.problems -> Chrome.problems "the list says No problems"
  use Asserts05
}

text Asserts06 "Asserts: the new Customer and Users appear, Canvas editor is gone, the label reads is drawn and Customer is left of Users"
diagram "typing new text redraws the chart" e2e file "e2e/chart.spec.ts" {
  Llm -> EditorPane.typing "types DSL text"
  EditorPane.files -> CompileProject.files "text changed"
  CompileProject.workspace -> ReadOnlyCanvas.workspace "chart redraws"
  use Asserts06
}

text Asserts07 "Asserts: no problems, and the five boxes have growing x positions that are all different"
diagram "a chart with one back link keeps the text order from left to right" e2e file "e2e/chart.spec.ts" {
  Llm -> EditorPane.typing "writes Reader, Parser, Binder, Store and Ui, with Ui back to Reader"
  EditorPane.files -> CompileProject.files "text changed"
  CompileProject.workspace -> LayoutScheduler.workspace "the order of the text is kept"
  LayoutScheduler -> ElkLayoutEngine.graph "one back link must not reorder the boxes"
  ElkLayoutEngine.layout -> ReadOnlyCanvas.layout "boxes sit in text order"
  use Asserts07
}

text Asserts08 "Asserts: two lines are drawn, and the back link drops 25 px below both boxes"
diagram "a back link loops under its nodes" e2e file "e2e/chart.spec.ts" {
  Llm -> EditorPane.typing "writes A -> B and B -> A back"
  EditorPane.files -> CompileProject.files "text changed"
  CompileProject.workspace -> DiagramProjector.diagram "two links"
  DiagramProjector.edges -> LinkEdge.edge "B -> A is marked as a back link"
  LinkEdge -> ReadOnlyCanvas "the back link is drawn as a loop"
  use Asserts08
}

text Asserts09 "Asserts: one problem Expected a name for the user, the stale badge, the old chart and a squiggle; fixing the text clears them"
diagram "a mistake shows in the problems list and keeps the last good chart" e2e file "e2e/chart.spec.ts" {
  Llm -> EditorPane.typing "types user { with no name"
  EditorPane.files -> LiveProject.files "text with a mistake"
  LiveProject.problems -> Chrome.problems "the list shows the mistake"
  LiveProject.problems -> EditorPane.problems "a red squiggle marks it"
  LiveProject.workspace -> ReadOnlyCanvas.workspace "the last good chart stays, marked stale"
  use Asserts09
}

text Asserts10 "Asserts: React view is shown, the breadcrumb has Canvas editor, edits is left of snapshot, and Main brings Developer back"
diagram "opening a component shows its level and the breadcrumb leads back" e2e file "e2e/chart.spec.ts" {
  Developer -> ReadOnlyCanvas "double-clicks Canvas editor"
  ReadOnlyCanvas -> Navigator.diagrams "opens the level inside"
  Navigator.current -> DiagramProjector.diagram "React view and the ports are drawn"
  DiagramProjector.nodes -> PlacementNode.node "input ports on the left, output ports on the right"
  Navigator.path -> Chrome "the breadcrumb shows Canvas editor; clicking Main goes back"
  use Asserts10
}

text Asserts11 "Asserts: Full and Boxed have an Open component button, Empty has none"
diagram "only a component with contents shows the open button" e2e file "e2e/chart.spec.ts" {
  Llm -> EditorPane.typing "writes components Empty, Full and Boxed"
  EditorPane.files -> CompileProject.files "text changed"
  box HasContents "Has something inside?"
  box OpenButton "Open component button"
  CompileProject -> PlacementNode "one card per component"
  PlacementNode -> HasContents "looks inside"
  HasContents -> OpenButton "Full and Boxed: yes; Empty: no button"
  use Asserts11
}

text Asserts12 "Asserts: Customer is shown and the breadcrumb holds one button"
diagram "an edit that removes the open component moves the view to the level that remains" e2e file "e2e/chart.spec.ts" {
  Developer -> EditorPane.typing "opens Canvas editor, then replaces the text without it"
  EditorPane.files -> LiveProject.files "text changed"
  LiveProject.workspace -> Navigator.diagrams "the open component is gone"
  Navigator -> ReadOnlyCanvas "the level that remains is shown"
  Navigator.path -> Chrome "the breadcrumb has one button"
  use Asserts12
}

text Asserts13 "Asserts: two tabs, and tab Two shows B and hides A"
diagram "several diagrams get a tab each" e2e file "e2e/chart.spec.ts" {
  Llm -> EditorPane.typing "writes diagrams One and Two"
  EditorPane.files -> CompileProject.files "text changed"
  CompileProject -> Chrome "one tab per diagram"
  Chrome -> Navigator "Developer clicks the tab Two"
  Navigator -> ReadOnlyCanvas "only B is shown, not A"
  use Asserts13
}

text Asserts14 "Asserts: the distance between Developer and Canvas editor stays the same"
diagram "dragging a node pans the chart and does not move the node within it" e2e file "e2e/chart.spec.ts" {
  Developer -> ReadOnlyCanvas "drags the node Developer"
  box Viewport "React Flow viewport"
  ReadOnlyCanvas -> Viewport "nodes cannot be moved, so the whole chart pans"
  Viewport -> PlacementNode "Developer and Canvas editor move together"
  Viewport -> LinkEdge "the links move with them"
  use Asserts14
}

text Asserts15 "Asserts: after a reload Users is drawn and Canvas editor is not"
diagram "the text survives a reload" e2e file "e2e/chart.spec.ts" {
  Llm -> EditorPane.typing "types text"
  EditorPane.files -> LiveProject.files "text changed"
  LiveProject.saved -> ProjectStorage.files "autosave after 500 ms"
  ProjectStorage -> ProjectKey "setItem: one JSON text"
  ProjectKey -> ProjectStorage "the page reloads: getItem"
  ProjectStorage.loaded -> LiveProject.files "the saved files come back"
  LiveProject.workspace -> ReadOnlyCanvas.workspace "the same chart is drawn"
  use Asserts15
}

text Asserts16 "Asserts: the download is main.flow, and the tabs are people.flow and main.flow"
diagram "export downloads each file and import replaces the project with the chosen files" e2e file "e2e/chart.spec.ts" {
  Developer -> Chrome "clicks Export, then Import"
  LiveProject.saved -> TextFiles.download "Export: main.flow downloads"
  TextFiles.picked -> LiveProject.files "Import: the chosen files replace the project"
  LiveProject.workspace -> ReadOnlyCanvas.workspace "Imported is drawn, Customer is gone"
  use Asserts16
}

text Asserts17 "Asserts: the problem names its file, the tab is marked, clicking it selects main.flow and shows a squiggle"
diagram "a second file can use what the first declares, and each problem opens its file" e2e file "e2e/chart.spec.ts" {
  Llm -> EditorPane.typing "declares Customer and Users in main.flow, uses them in file2.flow"
  EditorPane.files -> LiveProject.files "two files"
  LiveProject -> CompileProject "one namespace for all files"
  CompileProject.workspace -> ReadOnlyCanvas.workspace "reads is drawn between Customer and Users"
  CompileProject.problems -> Chrome.problems "a mistake in main.flow is listed as main.flow:3"
  Chrome -> EditorPane "Developer clicks the problem: main.flow opens"
  use Asserts17
}

text Asserts18 "Asserts: tabs main.flow and file2.flow after a reload, then main.flow alone and one diagram tab"
diagram "files survive a reload, and deleting one removes what it declared" e2e file "e2e/chart.spec.ts" {
  Developer -> Chrome "adds file2.flow, reloads, then deletes it"
  Chrome.files -> LiveProject.files "the list of files changes"
  LiveProject.saved -> ProjectStorage.files "autosave after 500 ms"
  ProjectStorage.loaded -> LiveProject.files "after a reload both files are back"
  LiveProject -> ReadOnlyCanvas "after the delete only one diagram tab is left"
  use Asserts18
}

text Asserts19 "Asserts: Canvas editor is visible again"
diagram "New project brings back the starter" e2e file "e2e/chart.spec.ts" {
  Developer -> Chrome "clicks New project"
  Chrome.files -> LiveProject.files "New project"
  StarterText -> LiveProject.files "the starter text replaces the text"
  LiveProject.workspace -> ReadOnlyCanvas.workspace "the starter chart is drawn again"
  use Asserts19
}

text Asserts20 "Asserts: the text pane hides, the chart is wider, and Show text or Escape brings the text back"
diagram "full screen hides the text, and Show text or Escape brings it back" e2e file "e2e/chart.spec.ts" {
  Developer -> Chrome "clicks Full screen"
  Chrome -> EditorPane "the text hides until Show text or Escape"
  Chrome -> ReadOnlyCanvas "the chart gets the whole width"
  use Asserts20
}

text Asserts21 "Asserts: the chart is over 500 px wide and starts below the editor"
diagram "a narrow window stacks the editor above the chart" e2e file "e2e/chart.spec.ts" {
  Developer -> EditorPane "makes the window 600 px wide"
  EditorPane -> ReadOnlyCanvas "the chart goes under the text and takes the full width"
  LiveProject.workspace -> ReadOnlyCanvas.workspace "Developer is still drawn"
  use Asserts21
}

text Asserts22 "Asserts: the panel shows the clicked resource in full, and closes with Close information or on the empty chart"
diagram "clicking a resource lists everything about it, and clicking the empty chart closes the panel" e2e file "e2e/chart.spec.ts" {
  Developer -> ReadOnlyCanvas "clicks User table, then Auth"
  ReadOnlyCanvas -> ResourceInfoPanel.selection "the panel opens after 300 ms and follows the click"
  box InfoLines "Kind, note, todo, ports"
  box PanelClosed "Panel closed"
  ResourceInfoPanel -> InfoLines "Database, One row per account, todo Add backups; Auth lists token : string"
  ReadOnlyCanvas -> PanelClosed "Close, or a click on the empty chart"
  use Asserts22
}

text Asserts23 "Asserts: the label is the topmost element at its centre, before and after selecting DSL app"
diagram "a link label is drawn above every link line, selected node or not" e2e file "e2e/chart.spec.ts" {
  Developer -> ReadOnlyCanvas "opens the starter, then selects DSL app"
  ReadOnlyCanvas -> DiagramProjector "projects the links"
  DiagramProjector.edges -> LinkEdge.edge "writes DSL text"
  box LabelOnTop "Label above every line"
  LinkEdge -> LabelOnTop "the label is portalled above the lines"
  use Asserts23
}

text Asserts24 "Asserts: the measured label sits under LayoutScheduler and ReadOnlyCanvas, back lines use the back-link colour and forward lines do not"
diagram "the starter's measured link loops under both nodes in the back-link colour (dark)" e2e file "e2e/chart.spec.ts" {
  Developer -> ReadOnlyCanvas "double-clicks DSL app, in the dark theme"
  ReadOnlyCanvas.sizes -> LayoutScheduler.sizes "measured"
  LayoutScheduler.layout -> ReadOnlyCanvas.layout "the measured link is a back link: it loops under both nodes"
  ReadOnlyCanvas -> LinkEdge "the loop is drawn in the back-link colour"
  use Asserts24
}

text Asserts25 "Asserts: the measured label sits under LayoutScheduler and ReadOnlyCanvas, back lines use the back-link colour and forward lines do not"
diagram "the starter's measured link loops under both nodes in the back-link colour (light)" e2e file "e2e/chart.spec.ts" {
  Developer -> ReadOnlyCanvas "double-clicks DSL app, in the light theme"
  ReadOnlyCanvas.sizes -> LayoutScheduler.sizes "measured"
  LayoutScheduler.layout -> ReadOnlyCanvas.layout "the measured link is a back link: it loops under both nodes"
  ReadOnlyCanvas -> LinkEdge "the loop is drawn in the back-link colour"
  use Asserts25
}

text Asserts26 "Asserts: labels one and two are 20 px apart under both nodes, and two lines into B.i end on the same point"
diagram "two port back links between the same pair run in different lanes, and a merged pair shares its last stretch" e2e file "e2e/chart.spec.ts" {
  Llm -> EditorPane.typing "writes A.o -> B.i and A.p -> B.j against B -> A"
  EditorPane.files -> CompileProject.files "text changed"
  CompileProject.workspace -> DiagramProjector.diagram "three links, two of them back links"
  DiagramProjector.edges -> LinkEdge.edge "each port pair gets its own lane; a shared port merges the lines"
  LinkEdge -> ReadOnlyCanvas "the labels one and two sit under both nodes"
  use Asserts26
}

// ---------------------------------------------------------------- e2e/info-panel.spec.ts

text Asserts27 "Asserts: street : string, country : Country, and Format none"
diagram "an artifact with a struct type lists the type in full and marks the empty fields none" e2e file "e2e/info-panel.spec.ts" {
  Developer -> ReadOnlyCanvas "clicks the artifact Home"
  ReadOnlyCanvas -> ResourceInfoPanel.selection "the panel opens"
  box TypeLines "Type Address: street, country"
  box NoneLines "Format: none"
  ResourceInfoPanel -> TypeLines "lists Address in full"
  ResourceInfoPanel -> NoneLines "an empty field says none"
  use Asserts27
}

text Asserts28 "Asserts: both nodes open the panel, and a click on the empty chart closes it"
diagram "a box and a port node inside an opened component open the panel too" e2e file "e2e/info-panel.spec.ts" {
  Developer -> ReadOnlyCanvas "double-clicks Auth"
  ReadOnlyCanvas -> PlacementNode "its box Verify password and port login are drawn"
  PlacementNode -> ResourceInfoPanel.selection "clicks Verify password, then login"
  box ShapeLines "Box or input port lines"
  ResourceInfoPanel -> ShapeLines "Box, no annotations; Input port, optional, validation non-empty"
  use Asserts28
}

// ---------------------------------------------------------------- e2e/navigation.spec.ts

text Asserts29 "Asserts: Back is hidden at the top, shown inside, and hidden again after Back"
diagram "Back leaves an opened component and is hidden at the top level" e2e file "e2e/navigation.spec.ts" {
  Developer -> ReadOnlyCanvas "double-clicks Canvas editor"
  ReadOnlyCanvas -> Navigator.diagrams "the level inside is shown"
  box BackShown "Back button"
  Navigator.path -> BackShown "Back appears"
  BackShown -> ReadOnlyCanvas "Developer clicks Back: the top level is back and Back hides"
  use Asserts29
}

text Asserts30 "Asserts: each Back moves up one level, and Back hides at the top"
diagram "Back goes up one level only, also in full screen" e2e file "e2e/navigation.spec.ts" {
  Developer -> ReadOnlyCanvas "opens Outer, then Inner"
  ReadOnlyCanvas -> Navigator.diagrams "two levels down"
  Navigator.path -> Chrome "the breadcrumb has three buttons"
  box BackOneLevel "Back, in full screen"
  Chrome -> BackOneLevel "Developer goes to full screen and clicks Back"
  BackOneLevel -> Navigator "up one level: Inner, then Outer"
  use Asserts30
}

// ---------------------------------------------------------------- e2e/codeapp.spec.ts

text AssertsCodeApp "Asserts: a Rust folder opens, the chart and the DSL text show it, and a reload restores it"
diagram "opens a crate folder, shows chart and text, and restores after reload" e2e file "e2e/codeapp.spec.ts" {
  Developer -> CodeFolder "picks a Rust folder"
  box CodeFolder "Code mode"
  box CodeText "Chart and DSL text"
  CodeFolder -> CodeText "the parsed crate"
  use AssertsCodeApp
}

// ---------------------------------------------------------------- e2e/overlap.spec.ts

text Asserts31 "Asserts: on every level no label lies on a node or on another label, and no link passes through another node"
diagram "on every level of the starter no label or link overlaps a node or another label (dark)" e2e file "e2e/overlap.spec.ts" {
  Developer -> ReadOnlyCanvas "opens every level of the starter, in the dark theme"
  ReadOnlyCanvas.sizes -> LayoutScheduler.sizes "measured"
  LayoutScheduler.layout -> ReadOnlyCanvas.layout "boxes, lines and labels get a place"
  box NoOverlap "Nothing overlaps"
  ReadOnlyCanvas -> NoOverlap "no label touches a node or a label, no line crosses another node"
  use Asserts31
}

text Asserts32 "Asserts: on every level no label lies on a node or on another label, and no link passes through another node"
diagram "on every level of the starter no label or link overlaps a node or another label (light)" e2e file "e2e/overlap.spec.ts" {
  Developer -> ReadOnlyCanvas "opens every level of the starter, in the light theme"
  ReadOnlyCanvas.sizes -> LayoutScheduler.sizes "measured"
  LayoutScheduler.layout -> ReadOnlyCanvas.layout "boxes, lines and labels get a place"
  box NoOverlapLight "Nothing overlaps"
  ReadOnlyCanvas -> NoOverlapLight "no label touches a node or a label, no line crosses another node"
  use Asserts32
}

text AssertsOwnLine "Asserts: no point of a link's own line falls inside its label, on forward links, back links and lanes"
diagram "every link label sits above its own line, never across it" e2e file "e2e/overlap.spec.ts" {
  Developer -> ReadOnlyCanvas "types a chart with forward links, a back link and two port lanes"
  ReadOnlyCanvas.sizes -> LayoutScheduler.sizes "measured"
  LayoutScheduler.layout -> ReadOnlyCanvas.layout "lines and labels get a place"
  box LabelAbove "Labels sit above their lines"
  ReadOnlyCanvas -> LabelAbove "each label is lifted clear of its own line"
  use AssertsOwnLine
}

// ---------------------------------------------------------------- e2e/tests-view.spec.ts

text Asserts33 "Asserts: Tests (13) is collapsed, the first file has a cap of 10, and the second file shows its title and note"
diagram "the info panel lists a component's tests by file, collapsed until opened, with a cap" e2e file "e2e/tests-view.spec.ts" {
  Developer -> ReadOnlyCanvas "clicks Parser"
  ReadOnlyCanvas -> ResourceInfoPanel.selection "the panel opens"
  box TestsByFile "Tests (13), grouped by file"
  box TestTitles "Test titles, 10 at first"
  ResourceInfoPanel -> TestsByFile "a collapsed Tests section"
  TestsByFile -> TestTitles "opens a file: 10 titles, then Show 2 more"
  use Asserts33
}

text Asserts34 "Asserts: the heading Bystander shows and there is no Tests section"
diagram "a resource with no tests shows no Tests section" e2e file "e2e/tests-view.spec.ts" {
  Developer -> ReadOnlyCanvas "clicks Bystander"
  ReadOnlyCanvas -> ResourceInfoPanel.selection "the panel opens"
  box NoTestsSection "Tests section (not drawn)"
  ResourceInfoPanel -> NoTestsSection "it has no tests, so nothing is listed"
  use Asserts34
}

text Asserts35 "Asserts: no extra tab, Bystander and Printer are absent, labels read 1. types text and 2. tree appears"
diagram "the Tests group opens an e2e diagram that shows only its resources, with numbered links" e2e file "e2e/tests-view.spec.ts" {
  Developer -> Chrome "opens the Tests group"
  box SpecGroup "Group for e2e/read.spec.ts"
  Chrome -> SpecGroup "one group per spec file"
  SpecGroup -> Navigator.diagrams "clicks Reader sees the tree"
  Navigator.current -> ReadOnlyCanvas.workspace "only Reader and Parser are drawn, with numbered links"
  use Asserts35
}

text Asserts36 "Asserts: three file tabs, no problems, and the sample view has the labels 1. types DSL text, 2. text changed, 3. chart redraws"
diagram "New project brings the sample tests and the sample e2e view of the starter" e2e file "e2e/tests-view.spec.ts" {
  Developer -> Chrome "clicks New project"
  Chrome.files -> LiveProject.files "New project"
  StarterText -> LiveProject.files "main.flow, tests.flow and e2e.flow"
  LiveProject.problems -> Chrome.problems "No problems"
  box SampleView "Tests group: typing new text redraws the chart"
  Chrome -> SampleView "opens the sample e2e view"
  use Asserts36
}
text Asserts37 "Asserts: no label lies on a node"
diagram "root level shows the modules and the external node" e2e file "e2e/codechart.spec.ts" {
  Developer -> ReadOnlyCanvas "the chart opens on the root level"
  box RootLevel "Root level: a, b, std"
  ReadOnlyCanvas -> RootLevel "no label lies on a node"
  use Asserts37
}

text Asserts38 "Asserts: Doc and Params read none"
diagram "clicking a node lists every fact, none where empty" e2e file "e2e/codechart.spec.ts" {
  Developer -> ReadOnlyCanvas "clicks the external node std"
  box FactList "Info panel: every fact, none where empty"
  ReadOnlyCanvas -> FactList "Doc and Params read none"
  use Asserts38
}

text Asserts39 "Asserts: Back returns to a, b, std"
diagram "open a container, then Back" e2e file "e2e/codechart.spec.ts" {
  Developer -> ReadOnlyCanvas "clicks Open on a, then Back"
  box ModuleLevel "Module a: f, g, lonely"
  ReadOnlyCanvas -> ModuleLevel "Back returns to a, b, std"
  use Asserts39
}

text Asserts40 "Asserts: approximate links are dashed"
diagram "hide private, hide tests and hide approximate links" e2e file "e2e/codechart.spec.ts" {
  Developer -> ReadOnlyCanvas "ticks and unticks the hiding boxes"
  box HidingLevel "Hidden nodes and dashed links"
  ReadOnlyCanvas -> HidingLevel "approximate links are dashed"
  use Asserts40
}

text Asserts41 "Asserts: no element has a rounded border"
diagram "square corners everywhere" e2e file "e2e/codechart.spec.ts" {
  Developer -> ReadOnlyCanvas "opens the chart and clicks a node"
  box SquareBoxes "Every box has square corners"
  ReadOnlyCanvas -> SquareBoxes "no element has a rounded border"
  use Asserts41
}

text Asserts42 "Asserts: panels sit beside the canvas and scroll"
diagram "side panels sit beside the canvas, never over nodes, and the info panel scrolls" e2e file "e2e/codechart.spec.ts" {
  Developer -> ReadOnlyCanvas "clicks a node with the pointer"
  box SidePanels "Panels beside the canvas, scrolling"
  ReadOnlyCanvas -> SidePanels "no node lies under a panel"
  use Asserts42
}

text Asserts43 "Asserts: a collapsed node shows [+] and its child count"
diagram "a collapsed node shows a marker with its child count" e2e file "e2e/codechart.spec.ts" {
  Developer -> ReadOnlyCanvas "clicks Collapse on a node"
  box FoldMarker "Collapsed node with [+] and count"
  ReadOnlyCanvas -> FoldMarker "the marker shows the child count"
  use Asserts43
}

text Asserts44 "Asserts: Code mode parses a crate in the dev server"
diagram "Code mode parses a crate under the dev server (module worker)" e2e file "e2e/codechart.spec.ts" {
  Developer -> ReadOnlyCanvas "picks a Rust folder on the dev server"
  box DevChart "Chart drawn, no page error"
  ReadOnlyCanvas -> DevChart "the module worker starts"
  use Asserts44
}

text Asserts45 "Asserts: Fit all shows every node, the minimap stays hidden while the chart fits, panels hide"
diagram "Fit all brings every node into the canvas, the minimap stays away while it fits, and the panels can hide" e2e file "e2e/codechart.spec.ts" {
  Developer -> ReadOnlyCanvas "clicks Fit all and Hide panels"
  box FitView "Every node inside the canvas"
  ReadOnlyCanvas -> FitView "the chart fits, so there is no minimap"
  use Asserts45
}

text Asserts46 "Asserts: a narrow canvas starts with the side panels collapsed"
diagram "a narrow canvas starts with the side panels collapsed" e2e file "e2e/codechart.spec.ts" {
  Developer -> ReadOnlyCanvas "opens the chart in a 900 px window"
  box NarrowChart "No side panels, Show panels button"
  ReadOnlyCanvas -> NarrowChart "the panels start collapsed"
  use Asserts46
}

text AssertsCrateVisible "Asserts: the crate-visible toggle starts off and can be switched on"
diagram "the crate-visible toggle starts off and can be switched on" e2e file "e2e/codechart.spec.ts" {
  Developer -> ReadOnlyCanvas "ticks Show crate-visible items"
  box CrateVisibleToggle "Unchecked at first, checked after the click"
  ReadOnlyCanvas -> CrateVisibleToggle "the box follows the setting"
  use AssertsCrateVisible
}

text Asserts47 "Asserts: a Cargo workspace folder gets an alert with its member folders"
diagram "a Cargo workspace gets an alert naming the member folders" e2e file "e2e/codeapp.spec.ts" {
  Developer -> ReadOnlyCanvas "picks a folder whose Cargo.toml is a workspace"
  box WorkspaceAlert "Alert: members listed, Pick one member folder."
  ReadOnlyCanvas -> WorkspaceAlert "the canvas shows the alert"
  use Asserts47
}

text AssertsCrateFolder "Asserts: a folder of crates without its own Cargo.toml gets an alert naming the crates"
diagram "a folder of crates with no Cargo.toml of its own lists the crates to pick" e2e file "e2e/codeapp.spec.ts" {
  Developer -> ReadOnlyCanvas "picks a folder that only holds crate folders"
  box CrateFolderAlert "This folder holds 2 crates: pick one"
  ReadOnlyCanvas -> CrateFolderAlert "the canvas lists the crates"
  use AssertsCrateFolder
}

text Asserts48 "Asserts: an empty module shows No items in this module"
diagram "an empty module says so" e2e file "e2e/codeapp.spec.ts" {
  Developer -> ReadOnlyCanvas "opens a module with no items"
  box EmptyLevel "No items in this module"
  ReadOnlyCanvas -> EmptyLevel "the canvas says it is empty"
  use Asserts48
}

text Asserts49 "Asserts: a level over the limit shows a notice and still draws"
diagram "a level over the limit shows a notice and still draws" e2e file "e2e/codeapp.spec.ts" {
  Developer -> ReadOnlyCanvas "opens a crate with 450 linked functions"
  box CappedLevel "Notice: Level too big, most linked nodes drawn"
  ReadOnlyCanvas -> CappedLevel "the chart shows a capped level"
  use Asserts49
}

text Asserts50 "Asserts: a dense level hides link labels until a link is hovered, then lights it and fades the rest"
diagram "a dense level hides link labels until a link is hovered, then lights it and fades the rest" e2e file "e2e/codeapp.spec.ts" {
  Developer -> ReadOnlyCanvas "opens a crate with over 60 links in one level"
  box HiddenLabels "No link labels on the canvas"
  ReadOnlyCanvas -> HiddenLabels "the chart hides the labels"
  box LitLink "Hovered link: label shown, link and its two nodes lit, the rest faded"
  Developer -> LitLink "points at a link"
  use Asserts50
}

text Asserts51 "Asserts: a missing Cargo.toml shows an alert"
diagram "a missing Cargo.toml shows an alert" e2e file "e2e/codeapp.spec.ts" {
  Developer -> ReadOnlyCanvas "opens a folder without Cargo.toml"
  box NoCargoAlert "Alert: No Cargo.toml found"
  ReadOnlyCanvas -> NoCargoAlert "the app shows an alert"
  use Asserts51
}

text Asserts52 "Asserts: a 300-node level says how many nodes are outside the view, and Fit all clears the note"
diagram "a 300-node level says how many nodes are outside the view, and Fit all clears the note" e2e file "e2e/codeapp.spec.ts" {
  Developer -> ReadOnlyCanvas "opens a crate with 300 functions"
  box OutsideNote "Note: N more nodes outside the view"
  ReadOnlyCanvas -> OutsideNote "the chart counts the hidden nodes"
  Developer -> OutsideNote "presses Fit all"
  use Asserts52
}

text Asserts53 "Asserts: compiler facts make a link proven, survive a reload, and can be removed"
diagram "compiler facts make a link proven, survive a reload, and can be removed" e2e file "e2e/codeapp.spec.ts" {
  Developer -> ReadOnlyCanvas "loads a .flowfacts.json file"
  box ProvenLink "Link: calls proven"
  ReadOnlyCanvas -> ProvenLink "the chart merges the compiler calls"
  Developer -> ProvenLink "removes the facts and the link is approximate again"
  use Asserts53
}
`

// The files of a new project: the starter text, its unit tests and its end-to-end views.
export const STARTER_FILES: readonly SourceFile[] = [
  { name: DEFAULT_FILE, text: STARTER },
  { name: 'tests.flow', text: TESTS_STARTER },
  { name: 'e2e.flow', text: E2E_STARTER },
]
