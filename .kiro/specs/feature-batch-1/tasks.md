# Implementation Plan: feature-batch-1

## Overview

Shared components are built before the features that use them. Property tests are optional (`*`), one per design property. Every task that changes the saved shape adds a test that loads an older-shape snapshot. After each numbered group run `npm run build`, `npm test` and `npm run lint`.

## Tasks

- [x] 1. Schema foundation
  - [x] 1.1 Export `SCHEMA_VERSION` (18) from `WorkspaceSnapshot`, use it in `WorkspaceSerializer` and `Workspace.toSnapshot`, and show it in the Project details dialog
    - _Requirements: 6.1_
  - [x] 1.2 Add `SnapshotMigrator` (v16 and v17 to v18) and make `WorkspaceSerializer.deserialize` accept 16, 17 and 18; add a test that loads a v17 snapshot
    - _Requirements: 6.1, 12.1, 22.5, 25.4_
  - [x] 1.3 Write property test for Property 10: older saves load
    - **Property 10: Older saves load**
    - **Validates: Requirements 12.1, 22.5, 25.4**

- [x] 2. Types as expressions
  - [x] 2.1 Add `TypeExpression`; change `Port`, `ConfigEntry` and `LocalVariable` from `typeId` to `typeIds` and `nullable`; update the serializer, mapper, view code and existing tests
    - _Requirements: 22.5, 24.1_
  - [x] 2.2 Add `TypeShapes` (`kind`, `values`, `fields`), `checkStructs`, `Workspace.setTypeShape`, and extend `Workspace.removeType` to check unions and struct fields
    - _Requirements: 22.1, 22.2, 22.3, 22.4, 22.6_
  - [x] 2.3 Build `TypePicker` (multi-select, nullable, "New type...") and use it in `PortList`, `ConfigEntriesDialog`, `ComponentDefinitionDialog` and `ResourcePicker`; extend `TypesDialog` for kind, values and fields
    - _Requirements: 22.1, 22.2, 22.3, 22.5, 23.1, 23.2, 24.1_
  - [x] 2.4 Write property test for Property 8: struct cycles
    - **Property 8: Struct cycles**
    - **Validates: Requirements 22.4**
  - [x] 2.5 Write property test for Property 9: type removal
    - **Property 9: Type removal**
    - **Validates: Requirements 22.6**

- [x] 3. Checkpoint: schema and types
  - Ensure build, tests and lint pass; ask the user if questions arise.

- [x] 4. Small view changes
  - [x] 4.1 Set `minZoom` to 0.1 in `CanvasView`
    - _Requirements: 2.1_
  - [x] 4.2 Let the config key field grow with `field-sizing: content` and a max width in `index.css`
    - _Requirements: 5.1_
  - [x] 4.3 Remove the icon from `ShapeNode` for a Box
    - _Requirements: 11.1_
  - [x] 4.4 Resize and centre the Diamond in `ShapeNode` and `index.css` (minimum size plus 30% padding)
    - _Requirements: 9.1, 9.2_
  - [x] 4.5 Raise the link label editor above nodes in `index.css` and `LinkEdge`
    - _Requirements: 10.1_

- [x] 5. Catalog sorting and display names
  - [x] 5.1 Add `sortEntries` and apply it to the list captured when `CatalogDialog` opens
    - _Requirements: 1.1, 1.2_
  - [x] 5.2 Add `displayName` and use it in `PlacementNode`, `ResourcePicker`, `ResourcesPanel` and `PlacementFinder`
    - _Requirements: 3.1, 3.2_
  - [x] 5.3 Write property test for Property 1: catalog order
    - **Property 1: Catalog order**
    - **Validates: Requirements 1.1**
  - [x] 5.4 Write property test for Property 2: display name
    - **Property 2: Display name**
    - **Validates: Requirements 3.1, 3.2**

- [x] 6. Resource fields and Inspector
  - [x] 6.1 Add `ResourceExtras` (`notes`, `example`, `showPreview`, `importedFrom`) to `Resource`, with setters, mapper and serializer support; add an older-snapshot test
    - _Requirements: 12.1, 14.1, 15.1, 44.2_
  - [x] 6.2 Split `Inspector` into `PlacementSection` and `ResourceSection`; add note, example, preview toggle and the placement count
    - _Requirements: 12.1, 14.1, 15.1, 34.1, 34.2_
  - [x] 6.3 Show the note icon and the name-and-count or first-5 preview in `PlacementNode`
    - _Requirements: 12.2, 12.3, 14.2_

- [x] 7. Config entries
  - [x] 7.1 Add `options`, `default`, `section` and `definesEnvVariableId` to `ConfigEntry`, with `ConfigEntryRules.check` called from `Workspace.setConfigEntries`; add an older-snapshot test
    - _Requirements: 17.1, 17.2, 18.1_
  - [x] 7.2 Update `ConfigEntriesDialog`: options and default fields, section grouping, Enter inserts an entry (`entryEdit.nextAfterEnter`)
    - _Requirements: 4.1, 4.2, 17.1, 18.1, 18.2_
  - [x] 7.3 Write property test for Property 3: Enter inserts an entry
    - **Property 3: Enter inserts an entry**
    - **Validates: Requirements 4.1**
  - [x] 7.4 Write property test for Property 5: config entry options
    - **Property 5: Config entry options**
    - **Validates: Requirements 17.2**
  - [x] 7.5 Write property test for Property 6: section grouping
    - **Property 6: Section grouping**
    - **Validates: Requirements 18.2**

- [x] 8. Exceptions and Log Channels as ports
  - [x] 8.1 Add `SideChannel`; make `ComponentDefinition` hold one per kind; extend `handleIds`, `PortRole` and `portNodeHandleIds`
    - _Requirements: 25.1, 25.2, 26.2_
  - [x] 8.2 Add the Log Channel catalog and `logIds` to `Workspace`, mapper and serializer; make `removeException` and `removeLogChannel` drop links and port nodes in one notification; add an older-snapshot test
    - _Requirements: 25.3, 25.4, 26.1_
  - [x] 8.3 Render channel handles in `PlacementNode` with a distinct style; add a Log Channels dialog and the lists in `ComponentDefinitionDialog`
    - _Requirements: 25.1, 25.2, 26.1_
  - [x] 8.4 Write property test for Property 11: side channel removal
    - **Property 11: Side channel removal**
    - **Validates: Requirements 25.3, 26.2**

- [x] 9. Ports and links
  - [x] 9.1 Add `validation` to `Port` and edit it in `PortList`; replace `PortPicker` by `PortVisibilityList`
    - _Requirements: 27.1, 27.2, 28.1_
  - [x] 9.2 Accept side handles on components in `handleIds`, always render them, and draw such links dashed through `toEdges`
    - _Requirements: 29.1, 29.2_
  - [x] 9.3 Give a local variable's port node both handles in `portNodeHandleIds`
    - _Requirements: 40.1_
  - [x] 9.4 Write property test for Property 12: hidden port
    - **Property 12: Hidden port**
    - **Validates: Requirements 27.2**
  - [x] 9.5 Write property test for Property 13: component handles
    - **Property 13: Component handles**
    - **Validates: Requirements 25.1, 29.1, 29.2**

- [x] 10. Delete policy, clipboard, saving and editor launcher
  - [x] 10.1 Add `DeletePolicy` and `DeleteFlow.requestMany`; use it in `CanvasView.onBeforeDelete` and show node and link counts in `ConfirmDialog`
    - _Requirements: 20.1, 20.2, 20.3_
  - [x] 10.2 Add `ClipboardStore` over `localStorage` and use it in `CanvasView` instead of the ref
    - _Requirements: 8.1, 8.2, 8.3_
  - [x] 10.3 Add `ProjectFileSaver` with `PickerFileSink` and `DownloadFileSink`; add Save As to `ProjectControls`
    - _Requirements: 19.1, 19.2, 19.3, 19.4_
  - [x] 10.4 Add `EditorLauncher` to `AppProvider`; render it in `Sidebar`; make the `Breadcrumb` navigate and open the definition editor
    - _Requirements: 7.1_
  - [x] 10.5 Write property test for Property 7: delete confirmation
    - **Property 7: Delete confirmation**
    - **Validates: Requirements 20.1, 20.2**
  - [x] 10.6 Write property test for Property 4: clipboard round trip
    - **Property 4: Clipboard round trip**
    - **Validates: Requirements 8.2, 8.3**

- [x] 11. Geometry and drag assistance
  - [x] 11.1 Add `Geometry` (`align`, `distribute`, `snapCentre`, `FrameMembership`) and `Diagram.moveNodes` with one notification
    - _Requirements: 31.1, 31.2, 31.3, 32.1_
  - [x] 11.2 Add `DragAssist`; in `CanvasView` apply axis lock, guides, centre snapping and box-select of links while Shift is held
    - _Requirements: 32.1, 36.1, 36.2, 37.1_
  - [x] 11.3 Write property test for Property 15: alignment
    - **Property 15: Alignment**
    - **Validates: Requirements 31.1, 31.2**
  - [x] 11.4 Write property test for Property 16: snap centre
    - **Property 16: Snap centre**
    - **Validates: Requirements 32.1**
  - [x] 11.5 Write property test for Property 20: axis lock
    - **Property 20: Axis lock**
    - **Validates: Requirements 36.1**
  - [x] 11.6 Write property test for Property 21: guides
    - **Property 21: Guides**
    - **Validates: Requirements 36.2**

- [x] 12. Bring up one level
  - [x] 12.1 Add `Workspace.relocate`, a `Navigator` parent lookup, and rebuild `moveIntoComponent` on `relocate`
    - _Requirements: 30.1, 30.2, 30.3, 30.4_
  - [x] 12.2 Write property test for Property 14: bring up one level
    - **Property 14: Bring up one level**
    - **Validates: Requirements 30.1, 30.2**

- [x] 13. Annotations
  - [x] 13.1 Add `AnnotationStore` to `Workspace` and `DiagramContext`, with snapshot support, cascade on removal and an older-snapshot test
    - _Requirements: 16.1, 33.1, 33.4_
  - [x] 13.2 Add `AnnotationPanel` and an Annotations list in `PlacementSection` and `ResourceSection`
    - _Requirements: 16.1, 33.2, 33.3_
  - [x] 13.3 Write property test for Property 17: annotation filter
    - **Property 17: Annotation filter**
    - **Validates: Requirements 33.2**
  - [x] 13.4 Write property test for Property 18: annotation cascade
    - **Property 18: Annotation cascade**
    - **Validates: Requirements 33.4**

- [x] 14. Frames
  - [x] 14.1 Add the `frame` Shape kind with `members`, membership update on drop, and snapshot support
    - _Requirements: 35.1, 35.3, 35.4, 35.5_
  - [x] 14.2 Render `ShapeNode` as a Frame behind other nodes; select members at Frame drag start so they move together; add Frame to the canvas menu
    - _Requirements: 35.1, 35.2_
  - [x] 14.3 Write property test for Property 19: frame membership
    - **Property 19: Frame membership**
    - **Validates: Requirements 35.2, 35.3, 35.4, 35.5**

- [x] 15. Directory and Library
  - [x] 15.1 Add `ResourceMembers` and the `directory` and `library` kinds; add `Workspace.setMembers`, cleanup in `removeFromRegistry`, snapshot support and an older-snapshot test
    - _Requirements: 38.1, 38.3, 38.4, 39.1, 39.2, 39.3_
  - [x] 15.2 Add a members dialog, node rendering, icons, `ResourcePicker` labels and the path field for Directory
    - _Requirements: 38.1, 38.2, 39.1_
  - [x] 15.3 Write property test for Property 22: member cycles
    - **Property 22: Member cycles**
    - **Validates: Requirements 38.3**
  - [x] 15.4 Write property test for Property 23: member cleanup
    - **Property 23: Member cleanup**
    - **Validates: Requirements 38.4, 39.2, 39.3**

- [x] 16. Merged links
  - [x] 16.1 Add `LinkMerger`; have `toEdges` set `data.merged`; draw the shared final segment in `LinkEdge`
    - _Requirements: 41.1, 41.2_
  - [x] 16.2 Write property test for Property 24: link merging
    - **Property 24: Link merging**
    - **Validates: Requirements 41.1, 41.2**

- [x] 17. Config files
  - [x] 17.1 Add `ConfigFileCodec` (`parse`, `format`) for `.env` and `.ini`
    - _Requirements: 42.1, 42.2, 42.3_
  - [x] 17.2 Add import and export actions for a configuration, and mark an entry that names an Environment Variable
    - _Requirements: 42.1, 42.2, 42.3, 42.5_
  - [x] 17.3 Write property test for Property 25: config file round trip
    - **Property 25: Config file round trip**
    - **Validates: Requirements 42.1, 42.2, 42.4**
  - [x] 17.4 Write property test for Property 26: skipped lines
    - **Property 26: Skipped lines**
    - **Validates: Requirements 42.3**

- [x] 18. Transform a Resource
  - [x] 18.1 Add `KIND_FIELDS`, `ResourceTransformer` and `Workspace.transformResource`
    - _Requirements: 43.1, 43.2, 43.3, 43.4, 43.5_
  - [x] 18.2 Write property test for Property 27: transform
    - **Property 27: Transform**
    - **Validates: Requirements 43.1, 43.2, 43.3**

- [x] 19. Project import
  - [x] 19.1 Add `SnapshotRemapper` and `Workspace.importComponents`
    - _Requirements: 44.1, 44.2_
  - [x] 19.2 Add `ProjectImporter` and the import dialog in `ProjectControls`
    - _Requirements: 44.1, 44.2, 44.3_
  - [x] 19.3 Write property test for Property 28: import
    - **Property 28: Import**
    - **Validates: Requirements 44.1, 44.3**

- [x] 20. Context Menu
  - [x] 20.1 Add `MenuModel` for Placement, link and canvas targets, including align, distribute, Bring up one level, Transform and Find
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 30.1, 31.1, 31.2, 43.1_
  - [x] 20.2 Add `ContextMenu` to `CanvasView` replacing the pane menu; wire Edit through `EditorLauncher`
    - _Requirements: 13.1, 13.2, 13.3, 13.4_
  - [x] 20.3 Write property test for Property 29: one undo step
    - **Property 29: One undo step**
    - **Validates: Requirements 25.3, 27.2, 30.4, 31.3, 43.5**

- [x] 21. Documentation
  - [x] 21.1 Update the diagrams in `docs/diagrams/` for the new components and the v18 snapshot
    - _Requirements: 6.1_
  - [x] 21.2 Update `docs/clear-saved-data.md` for the new `schemaVersion`
    - _Requirements: 6.1_

- [x] 22. Final checkpoint
  - Ensure build, tests and lint pass; ask the user if questions arise.

- [x] 23. Browser tests (Playwright), fixing every bug they find
  - [x] 23.1 Canvas: zoom range, Diamond, Box, link label editor, snap by centre, axis lock and guides, box-select of links, align and distribute
    - _Requirements: 2.1, 9.1, 9.2, 10.1, 11.1, 31.1, 31.2, 31.3, 32.1, 36.1, 36.2, 37.1_
  - [x] 23.2 Context menu actions: Rename, Edit, Duplicate, Copy and paste, Delete, Find, Bring up one level, Transform; delete confirmation; clipboard surviving a reload
    - _Requirements: 8.1, 8.2, 13.1, 13.2, 13.3, 13.4, 20.1, 20.2, 20.3, 30.1, 30.2, 30.4, 43.1, 43.2, 43.4_
  - [x] 23.3 Inspector and side panels: display name, notes and note icon, example, placement count, configuration preview, annotations, breadcrumb editor, schema version, catalog order
    - _Requirements: 1.1, 1.2, 3.1, 6.1, 7.1, 12.2, 12.3, 14.1, 14.2, 15.1, 16.1, 33.1, 33.2, 33.3, 34.1, 34.2_
  - [x] 23.4 Dialogs: config entries (Enter, key width, allowed values, sections, `.env`/`.ini` import and export), Data Type picker and type shapes, local variable types, port validation
    - _Requirements: 4.1, 4.2, 5.1, 17.1, 17.2, 18.1, 18.2, 22.1, 22.2, 22.3, 22.5, 23.1, 23.2, 24.1, 28.1, 42.1, 42.2, 42.3, 42.5_
  - [x] 23.5 Ports and structure: exception and log handles, port visibility, port-less dashed links, writable local variables, merged links, frames, Directory and Library
    - _Requirements: 25.1, 25.2, 26.1, 27.1, 27.2, 29.1, 29.2, 35.1, 35.2, 35.3, 35.4, 35.5, 38.1, 38.2, 39.1, 40.1, 41.1_
  - [x] 23.6 Project files: Save with the file picker, Save As, download fallback, cancel, project import
    - _Requirements: 19.1, 19.2, 19.3, 19.4, 44.1, 44.2, 44.3_
  - [x] 23.7 Checkpoint: build, unit tests, lint and the whole browser suite pass together

## Notes

- Tasks marked `*` are optional property tests.
- Requirement 21 (item 21) was removed by the user, so the numbering skips it.
- Item 37 is implemented as box-selecting links and nodes (see Key decisions in the design).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["1.3", "2.1", "4.1", "4.2", "4.3", "4.4", "4.5", "5.1", "5.2"] },
    { "id": 2, "tasks": ["2.2", "5.3", "5.4", "6.1", "8.1", "10.1", "10.2", "10.3", "11.1", "12.1", "16.1"] },
    { "id": 3, "tasks": ["2.3", "6.2", "6.3", "7.1", "8.2", "10.4", "10.5", "10.6", "11.2", "11.3", "11.4", "12.2", "13.1", "15.1", "16.2", "17.1"] },
    { "id": 4, "tasks": ["2.4", "2.5", "3", "7.2", "8.3", "8.4", "9.1", "9.2", "11.5", "11.6", "13.2", "13.3", "13.4", "14.1", "15.2", "15.3", "15.4", "17.2", "17.3", "17.4", "18.1"] },
    { "id": 5, "tasks": ["7.3", "7.4", "7.5", "9.3", "9.4", "9.5", "14.2", "18.2", "19.1"] },
    { "id": 6, "tasks": ["14.3", "19.2", "19.3", "20.1"] },
    { "id": 7, "tasks": ["20.2"] },
    { "id": 8, "tasks": ["20.3", "21.1", "21.2"] },
    { "id": 9, "tasks": ["22"] },
    { "id": 10, "tasks": ["23.1", "23.2", "23.3", "23.4", "23.5", "23.6"] },
    { "id": 11, "tasks": ["23.7"] }
  ]
}
```
