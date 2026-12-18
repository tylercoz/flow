# Design Document

## Overview

Forty-three features (items 1 to 44 except 21) added to the existing three-layer app: `domain` (pure TypeScript), `persistence`, `view` (React). The design groups them into shared components so that each rule has one home. The existing patterns stay: `Resource` and `ComponentDefinition` mutate through `Workspace`, every public operation notifies once (one undo step), and the serializer whitelists fields.

### Key decisions

1. **One schema bump to 18.** Every new field is optional on read. Versions 16, 17 and 18 load. The only restructured field is a port's `typeId`, which becomes `typeIds` (migrated in the serializer). `SCHEMA_VERSION` becomes one exported constant, used by the serializer, the snapshot type, and the Project details dialog (Requirement 6).
2. **Types become expressions.** A `TypeExpression` (`typeIds` plus `nullable`) replaces a single `typeId` on ports, config entries and local variables. Artifacts and input objects keep one `typeId`, because they are one value of one type.
3. **Exceptions and Logs share one mechanism**, `SideChannel`. This avoids two copies (Requirements 25, 26).
4. **Directory and Library share one mechanism**, `ResourceMembers`: a list of Resource ids with a per-kind allow-list and a cycle rule (Requirements 38, 39).
5. **Port-less links reuse side handles.** A component's valid handle ids become its port ids plus the four side ids. No new link concept (Requirement 29).
6. **Link merging is drawn, not stored** (Requirement 41).
7. **Frames are a third Shape kind** with a member id list, not a new Resource kind, so they stay per Level and need no Resource lifecycle (Requirement 35).
8. **`Resource` gains one trailing `extras` constructor parameter** instead of more positional ones. Existing calls keep working.
9. **Item 37 is read as "box-select links and nodes"** (Requirement 37). If you meant bend points of one link, say so before implementation.
10. **Requirement 12 changes how existing configurations look:** a missing flag loads as false, so older saves stop showing the preview until the flag is turned on.

## Architecture

```mermaid
flowchart TD
  subgraph view
    CM[ContextMenu + MenuModel]
    EL[EditorLauncher]
    TP[TypePicker]
    AP[AnnotationPanel]
    IN[Inspector sections]
    CV[CanvasView]
    DA[DragAssist]
    LM[LinkMerger]
  end
  subgraph domain
    WS[Workspace]
    TE[TypeExpression + TypeShapes]
    SC[SideChannel]
    RM[ResourceMembers]
    AS[AnnotationStore]
    RT[ResourceTransformer]
    LR[LevelRelocator]
    GE[Geometry: Aligner, SnapRule, FrameMembership]
    DP[DeletePolicy]
  end
  subgraph persistence
    SER[WorkspaceSerializer + SnapshotMigrator]
    CB[ClipboardStore]
    FS[ProjectFileSaver]
    CC[ConfigFileCodec]
    PI[ProjectImporter]
  end
  CV --> CM & DA & LM & EL
  CM --> LR & RT & GE
  IN --> AS & TP
  WS --> TE & SC & RM & AS & RT & LR & DP
  PI --> SER
  PI --> WS
  CC --> WS
  FS --> SER
  CB --> WS
```

## Components and Interfaces

Each entry lists responsibility, public interface, collaborators and the requirements it serves.

### Domain

**TypeExpression** (value object, `domain/TypeExpression.ts`). Responsibility: a set of Data Type ids plus a nullable flag, and its display text. Interface: `{ typeIds: readonly string[]; nullable: boolean }`, `formatType(expr, nameOf): string` (`A | B?`), `usesType(expr, id)`. Collaborators: `Port`, `ConfigEntry`, `LocalVariable`. Requirements: 22.5, 24.1.

**TypeShapes** (`domain/DataType.ts`, `TypeShapeRules.ts`). Responsibility: kind, enum values and struct fields of a `DataType`, and the struct cycle rule (reuses `reaches` from `DiagramGraph`). Interface: `DataType = { id, name, kind, values?, fields? }`, `checkStructs(types): DomainError | null`. Collaborators: `Workspace.setTypeShape`, `Workspace.removeType` (now also checks unions and struct fields). Requirements: 22.1 to 22.4, 22.6.

**SideChannel** (`domain/SideChannel.ts`). Responsibility: a per-component ordered list of catalog ids that act as extra output handles outside and as link-accepting port nodes inside. Parameterised by `kind: 'exception' | 'log'`. Interface: `ids`, `set(ids)`, `drop(id)`, `handleIds()`. Collaborators: `ComponentDefinition` (holds one per kind), `handleIds()` in `ResourceKinds`, `portNodeHandleIds()`, `Workspace.removeException/removeLogChannel`. `Workspace` gains a `Catalog<LogChannel>` beside the Exception one. `PortRole` adds `'exception' | 'log'`. Requirements: 25, 26.

**ResourceMembers** (`domain/ResourceMembers.ts`). Responsibility: ordered Resource ids for a Directory or Library, the allow-list per kind (`directory`: artifact, directory; `library`: component) and the cycle rule. Interface: `ids`, `set(ids, lookup)` (throws `INVALID_RESOURCE`, `REFERENCE_CYCLE`), `drop(id)`. Collaborators: `Resource.extras.members`, `Workspace.setMembers`, `Workspace.removeFromRegistry` (calls `drop`). Requirements: 38, 39.

**AnnotationStore** (`domain/AnnotationStore.ts`). Responsibility: Annotations `{ id, kind, text, status, targetId, targetKind }` and queries. Interface: `add`, `update`, `remove`, `removeTarget(targetId)`, `filter({kind?, status?})`, `all`. Collaborators: `Workspace` (owns it, notifies once per operation), `DiagramContext.annotations` (so `Diagram.dropNode` removes placement Annotations silently), `removeFromRegistry` (Resource Annotations). Requirements: 16, 33.

**LevelRelocator** (`domain/Workspace.relocate`). Responsibility: move nodes between two Levels with copy, paste and delete in one change. `moveIntoComponent` becomes a call to it, and Bring up one level is the opposite call. Interface: `relocate(from, to, nodeIds, origin): { moved: Placement[]; droppedLinks: number }`. Collaborators: `Workspace.copy`, `paste`, `Navigator` (finds the parent Level and the component Placement). Requirements: 30.

**Geometry** (`domain/Geometry.ts`, pure functions, no state). `align(nodes, mode)`, `distribute(nodes, axis)`, `snapCentre(node, grid)`, `FrameMembership.membersAt(frame, nodes)`, `Diagram.moveNodes(Map<id, Position>)` applies a batch with one notification. Requirements: 31, 32, 35.

**ResourceTransformer** (`domain/ResourceTransformer.ts`). Responsibility: plan and apply a kind change. Interface: `plan(resource, newKind): { droppedFields: string[]; droppedLinks: number }`, `Workspace.transformResource(id, newKind)`. Rules come from a `KIND_FIELDS` table in `ResourceKinds` (which kind has remote, format, entries, type, members). Collaborators: `Resource`, `kindInvariantError`, `checkLink`. Requirements: 43.

**DeletePolicy** (`view/DeleteFlow.ts` collaborator, pure). Interface: `needsConfirmation(targets, impactOf): boolean`. Rules: a component with contents, or 5 or more nodes. `DeleteFlow.requestMany` uses it, replacing the per-node calls in `CanvasView.onBeforeDelete`. Requirements: 20.

**Display helpers** (`view/displayName.ts`): `displayName(resource, types)` returns the name or the type name. Used by `PlacementNode`, `ResourcePicker`, `ResourcesPanel`, `PlacementFinder`. Requirements: 3.

**Existing classes extended:**
- `Resource`: `notes`, `example`, `members`, `showPreview`, `importedFrom` (via `extras`). Requirements: 12, 14, 15, 44.2.
- `Port`: `typeIds`, `nullable`, `validation`. Requirements: 22.5, 28.
- `ConfigEntry`: type expression, `options`, `default`, `section`. A `ConfigEntryRules.check(entry, format)` throws `INVALID_CONFIG_ENTRY`. Requirements: 17, 18.
- `LocalVariable`: type expression and `format`. Requirements: 24.
- `Shape`: kind `frame`, `members`. Requirements: 35.
- `ResourceKinds`: kinds `directory`, `library`. Component `handleIds` adds `SIDE_PORTS`; local port nodes use `SIDE_PORTS` for both roles. Requirements: 25, 29, 38, 39, 40.

### Persistence

**SnapshotMigrator** (`persistence/SnapshotMigrator.ts`). Responsibility: bring v16 and v17 raw objects to v18 shape (`typeId` to `typeIds`, defaults for missing fields). The existing `hideUnlinkedPortNodes` stays as the 16 step. `WorkspaceSerializer.deserialize` calls it first, then parses and whitelists the new fields. Requirements: 6, 12, 14, 15, 17, 18, 22, 24 to 26, 28, 33, 35, 38, 39, 44.

**ClipboardStore** (`persistence/ClipboardStore.ts`). Responsibility: persist the copied `Copied` value (fragment, port nodes, sizes as entries) to `localStorage` under a fixed key, without expiry. Interface: `save(copied)`, `load(): Copied | null` (corrupt data returns null and clears the key). Replaces the `useRef` in `CanvasView`. Requirements: 8.

**ProjectFileSaver** (`persistence/ProjectFileSaver.ts`). Responsibility: Save and Save As through an injected `FileSink` interface with two implementations: `PickerFileSink` (File System Access API, keeps the handle) and `DownloadFileSink` (existing `FileTransfer`). Cancel (`AbortError`) returns without error. `ProjectFiles` delegates its save to it. Requirements: 19.

**ConfigFileCodec** (`persistence/ConfigFileCodec.ts`, pure). Interface: `parse(text, format): { entries; skipped: number }`, `format(entries, format): string`. `Workspace.createPlacedResource` gets a `configuration` spec with entries for the import. Entries whose key equals an Environment Variable name are marked by the `definesEnvVariableId` field. Requirements: 42.

**ProjectImporter** (`persistence/ProjectImporter.ts`). Responsibility: read a project file through `WorkspaceSerializer`, let the user choose components, and call `Workspace.importComponents(snapshot, componentIds)`. A `SnapshotRemapper` gives every copied id a new value and maps types, exceptions, environment variables and log channels by case-insensitive name (adding missing ones). Requirements: 44.

### View

**EditorLauncher** (`view/EditorLauncher.ts`, an `ObservableStore`). `openDefinition(resourceId)`, `openEntries(resourceId)`, `current`. Rendered once by `Sidebar`. Used by the breadcrumb, the Context Menu and the Inspector. Requirements: 7, 13.1.

**MenuModel** (`view/MenuModel.ts`, pure). `menuFor(target, ctx): MenuItem[]` returns the items for a Placement, a link or the canvas, and an empty list in a read-only view. `ContextMenu` renders it. Collaborators: `Aligner`, `LevelRelocator`, `ResourceTransformer`, `EditorLauncher`, `PlacementFinder`. The current canvas menu is replaced by the canvas target. Requirements: 13, 30, 31, 43.

**TypePicker** (`view/TypePicker.tsx`). A multi-select of Data Types, a nullable checkbox and "New type...". Used by `PortList`, `ConfigEntriesDialog`, `ComponentDefinitionDialog` (local variables) and `ResourcePicker` (single mode). Requirements: 22.5, 23, 24.

**CatalogDialog** gets `sortEntries(entries)` (pure) applied to the list captured when it opens. Requirements: 1.

**PortVisibilityList** replaces `PortPicker`: every port of the component with a show/hide toggle, built on the existing `portChoices`. Requirements: 27.

**Inspector sections:** `PlacementSection` (placement actions, Placement Annotations) and `ResourceSection` (all Resource fields, note, example, placement count, Resource Annotations). The existing `Inspector` composes them. Requirements: 14, 15, 33, 34.

**AnnotationPanel** (`view/AnnotationPanel.tsx`): list, kind and status filters, click reveals the target through the existing reveal path. Requirements: 33.

**DragAssist** (`view/DragAssist.ts`, pure). `lockAxis(start, current)`, `guides(moving, others, tolerance)`. `CanvasView` applies them in `onNodeDrag` while Shift is held. Frame dragging selects the Frame's members at drag start so React Flow moves them together. Requirements: 35.2, 36.

**LinkMerger** (`view/LinkMerger.ts`, pure). `mergeGroups(edges): Set<edgeId>` groups edges by target node and handle. `toEdges` adds `data.merged` and `data.dashed`. `LinkEdge` ends a merged edge with a segment through a join point a fixed distance before the target and draws the rest dashed when `dashed`. Requirements: 29.2, 41.

**Smaller view changes** (no new classes): zoom `minZoom` 0.1 (2); key field `field-sizing: content` with a max width (5); diamond minimum size and CSS (9); label z-index (10); remove the Box icon (11); preview flag in `ResourceBody` (12); note icon (14.2); Enter handler `entryEdit.nextAfterEnter` next to `portEdit.ts` (4); snap by centre in `CanvasView` using `snapCentre` (32); Box-select selects links between selected nodes (37); Project details shows `SCHEMA_VERSION` (6).

## Data Models

```ts
// WorkspaceSnapshot v18 (additions only; all optional on read)
type Port = { id; name; typeIds: string[]; nullable?: boolean; multiple?: boolean; optional?: boolean; validation?: string }
type DataType = { id; name; kind?: 'primitive' | 'enum' | 'struct'; values?: string[]; fields?: { name: string; typeId: string }[] }
type ConfigEntry = { id; key; typeIds: string[]; nullable?: boolean; note; options?: string[]; default?: string; section?: string; definesEnvVariableId?: string }
type LocalVariable = { id; name; typeIds?: string[]; nullable?: boolean; format?: string }
type ResourceDto = { /* existing */ notes?: string; example?: string; members?: string[]; showPreview?: boolean; importedFrom?: string }
type ComponentDto = { /* existing */ logIds?: string[] }
type ShapeKind = 'box' | 'diamond' | 'frame'   // ShapeDto.members?: string[] for a frame
type AnnotationDto = { id; kind: 'decision'|'issue'|'todo'|'change'|'edge-case'|'assumption'; text; status: 'open'|'done'; targetId; targetKind: 'resource'|'placement' }
type WorkspaceSnapshot = { schemaVersion: 18; /* existing */ logs?: ExceptionType[]; annotations?: AnnotationDto[] }
```

Migration: a v16/v17 port or entry with `typeId: string` loads as `typeIds: [id]`; `typeId: null` loads as `[]`. A missing optional field loads as empty (`''`, `[]`, `false`). Docs: `docs/clear-saved-data.md` notes the new version.

`ResourceKind` gains `'directory' | 'library'`. `RESOURCE_KINDS` marks both untyped. `FIXED_HANDLES` gives both the side handles.

## Error Handling

- Domain rules throw `DomainError` with new codes `INVALID_CONFIG_ENTRY`, `TYPE_CYCLE`, `INVALID_MEMBER`, `NOT_TRANSFORMABLE`. Views catch them and post a transient notice (the existing pattern).
- Corrupt files (project, import, clipboard) throw `PersistenceError` or return null. No workspace change happens before validation succeeds.
- Picker cancel is not an error.
- A `.env` or `.ini` line that cannot be parsed is counted and reported once.
- A save that cannot write posts the existing save-failure notice.

## Testing Strategy

- Property-based tests with fast-check 4, at least 100 runs each, in `*.property.test.ts`. Each property below is one test, tagged `Feature: feature-batch-1, Property N`.
- Example tests (Vitest) for UI rendering, Context Menu content, Inspector sections, file picker behaviour (fake `FileSink`), older-snapshot loads (one per bumped field set).
- Playwright browser tests (`e2e/*.spec.ts`, Chromium) cover every requirement whose behaviour depends on real layout, pointer input or the DOM, including the CSS-only items (2, 5, 9.2, 10). `e2e/fixtures.ts` seeds the starting workspace through the domain API. A test that finds a bug stays, and the bug is fixed at its cause until the test passes.
- Existing arbitraries in `domain/testing/workspaceArbitrary.ts` extend to the new fields. Existing tests that build ports with `typeId` change to `typeIds`.
- `npm run build`, `npm test` and `npm run lint` pass after each task group.

## Correctness Properties

### Property 1: Catalog order

*For any* list of entries, `sortEntries` returns a permutation sorted by case-insensitive name with empty names last.

**Validates: Requirements 1.1**

### Property 2: Display name

*For any* typed Resource and type list, the display name equals the name when it is non-empty and the type's name otherwise, and the Resource's stored name is unchanged.

**Validates: Requirements 3.1, 3.2**

### Property 3: Enter inserts an entry

*For any* entries and index, `nextAfterEnter` returns the list with one empty entry inserted after the index, except that it returns the list unchanged when the index is last and that entry's key is empty.

**Validates: Requirements 4.1**

### Property 4: Clipboard round trip

*For any* `Copied` value, `load(save(c))` equals `c`, and *for any* string stored under the clipboard key, `load` returns null or a valid value without throwing.

**Validates: Requirements 8.2, 8.3**

### Property 5: Config entry options

*For any* entry, `ConfigEntryRules.check` accepts it exactly when its options are empty or contain its default.

**Validates: Requirements 17.2**

### Property 6: Section grouping

*For any* entries, grouping by section returns every entry exactly once and keeps the relative order of entries within a section.

**Validates: Requirements 18.2**

### Property 7: Delete confirmation

*For any* list of delete targets, `needsConfirmation` is true exactly when the list has 5 or more nodes or contains a component with at least one Placement inside.

**Validates: Requirements 20.1, 20.2**

### Property 8: Struct cycles

*For any* set of struct types with fields, `checkStructs` reports a cycle exactly when a reference model (depth-first search over field type ids) finds one.

**Validates: Requirements 22.4**

### Property 9: Type removal

*For any* workspace and type, `removeType` throws `TYPE_IN_USE` exactly when a port, entry, local variable, Resource, union or struct field refers to the type, and otherwise removes it.

**Validates: Requirements 22.6**

### Property 10: Older saves load

*For any* v16 or v17 snapshot, `deserialize` succeeds, yields `schemaVersion` 18, maps each `typeId` to `typeIds` (`null` to `[]`), and `deserialize(serialize(restore(s)))` equals `deserialize(s)`.

**Validates: Requirements 12.1, 22.5, 25.4**

### Property 11: Side channel removal

*For any* workspace and any Exception or Log Channel, removing it leaves no link end, port node or component list entry referring to it.

**Validates: Requirements 25.3, 26.2**

### Property 12: Hidden port

*For any* component and port, hiding the port leaves no port node of it and no link ending on one.

**Validates: Requirements 27.2**

### Property 13: Component handles

*For any* component and role, `handleIds` contains all four side ids and the ids of its ports, Exceptions and Log Channels for the matching role, and a link is dashed exactly when one of its ends is a side id on a component.

**Validates: Requirements 25.1, 29.1, 29.2**

### Property 14: Bring up one level

*For any* Level with a parent and any selection, `relocate` to the parent keeps every moved node's Resource id, adds that many nodes to the parent, and reports a dropped-link count equal to the links with exactly one end in the selection.

**Validates: Requirements 30.1, 30.2**

### Property 15: Alignment

*For any* selection, an align operation makes the aligned coordinate equal for every node and leaves the other coordinate unchanged, a distribute operation makes the gaps between neighbours equal, and each is idempotent.

**Validates: Requirements 31.1, 31.2**

### Property 16: Snap centre

*For any* node and grid size, the snapped centre is a multiple of the grid, lies within half a grid step of the original centre, and snapping again changes nothing.

**Validates: Requirements 32.1**

### Property 17: Annotation filter

*For any* annotations and filter, the result is exactly the annotations matching the filter's kind and status.

**Validates: Requirements 33.2**

### Property 18: Annotation cascade

*For any* workspace with annotations, deleting a Resource or Placement leaves no annotation whose target is it or any node or Resource deleted with it.

**Validates: Requirements 33.4**

### Property 19: Frame membership

*For any* frame and nodes, nodes whose centre lies inside the frame are its members and all others are not, moving the frame by a vector moves each member by that vector, and deleting the frame leaves every member in the Level.

**Validates: Requirements 35.2, 35.3, 35.4, 35.5**

### Property 20: Axis lock

*For any* drag start and current point, `lockAxis` changes at most one coordinate, that of the larger absolute delta, and applying it twice equals applying it once.

**Validates: Requirements 36.1**

### Property 21: Guides

*For any* moving node and other nodes, `guides` returns a vertical guide exactly where an edge or centre x of the moving node is within tolerance of one of another node, and the same for horizontal.

**Validates: Requirements 36.2**

### Property 22: Member cycles

*For any* set of Directories with members, `set` throws exactly when a reference model finds a cycle or a member kind is not allowed for the container's kind.

**Validates: Requirements 38.3**

### Property 23: Member cleanup

*For any* workspace, deleting a Resource removes its id from every Directory and Library, and a Library holds only component Resource ids.

**Validates: Requirements 38.4, 39.2, 39.3**

### Property 24: Link merging

*For any* links of a Level, `mergeGroups` marks a link exactly when another link shares its target node and handle, and the stored links are unchanged.

**Validates: Requirements 41.1, 41.2**

### Property 25: Config file round trip

*For any* entries with valid keys, `parse(format(entries, f), f)` returns the same keys, defaults and sections, and skips none.

**Validates: Requirements 42.1, 42.2, 42.4**

### Property 26: Skipped lines

*For any* file text made of valid lines and invalid lines, `parse` returns every valid line's entry and reports `skipped` equal to the invalid line count.

**Validates: Requirements 42.3**

### Property 27: Transform

*For any* non-component Resource and target kind, `transformResource` keeps name and note, keeps format and type only where the target kind allows them, reports in `plan` exactly the dropped fields, leaves only links that pass `checkLink`, and `NOT_TRANSFORMABLE` is thrown for a component.

**Validates: Requirements 43.1, 43.2, 43.3**

### Property 28: Import

*For any* valid project file and chosen components, `importComponents` adds structure with the same counts, all ids across the workspace are unique, and the result passes `deserialize`. *For any* corrupt file, the workspace capture is unchanged.

**Validates: Requirements 44.1, 44.3**

### Property 29: One undo step

*For any* compound operation (relocate, align, distribute, transform, side channel removal, port hide), one `undo` restores the capture taken before it.

**Validates: Requirements 25.3, 27.2, 30.4, 31.3, 43.5**
