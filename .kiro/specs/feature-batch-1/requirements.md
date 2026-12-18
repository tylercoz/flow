# Requirements Document

## Introduction

Items 1 to 44 of `new_features.md` (source: `Flow.md`). Architectural items 45 to 49 and item 21 are out of scope. Questions the user left unanswered use the suggested defaults in `new_features.md`. Every change to the saved shape loads older saves (`schemaVersion` 16 and 17 still load) and has a test with an older-shape snapshot.

## Glossary

- **Flow**: the diagramming application.
- **Level**: one diagram shown on the canvas.
- **Resource**: a shared, named thing placed on Levels (component, artifact, configuration and so on).
- **Placement**: one appearance of a Resource on a Level.
- **Shape**: a Box or Diamond owned by one Level.
- **Port**: a named, typed input or output of a component.
- **Side handle**: one of the four generic connection points (top, right, bottom, left) of a node.
- **Catalog Dialog**: the shared dialog that lists Data Types, Exceptions, Environment Variables and Log Channels.
- **Annotation**: a note of kind decision, issue, todo, change, edge-case or assumption attached to a Resource or Placement.
- **Context Menu**: the menu opened by right-click.

## Requirements

### Requirement 1: Catalog sorting

**User Story:** As a user, I want catalog entries sorted, so that I can find them.

#### Acceptance Criteria

1. WHEN a Catalog Dialog opens, THE Flow SHALL list its entries sorted by name, case-insensitive, with unnamed entries last.
2. WHEN an entry is added or renamed while the dialog is open, THE Flow SHALL keep the displayed order unchanged until the dialog reopens.

### Requirement 2: Zoom range

**User Story:** As a user, I want to zoom out further, so that I can see large diagrams.

#### Acceptance Criteria

1. THE Flow SHALL allow zooming out to 0.1.

### Requirement 3: Artifact default name

**User Story:** As a user, I want an unnamed artifact to show its type, so that it is never blank.

#### Acceptance Criteria

1. WHILE an artifact or input object has an empty name, THE Flow SHALL display its Data Type name in its place.
2. THE Flow SHALL keep the stored name empty in that case.

### Requirement 4: Config entry keyboard

**User Story:** As a user, I want Enter to add an entry, so that I can type a list quickly.

#### Acceptance Criteria

1. WHEN Enter is pressed in a config entry key field, THE Flow SHALL insert an empty entry below it and focus its key field.
2. IF the entry is the last one and its key is empty, THEN THE Flow SHALL not add another entry.

### Requirement 5: Config key width

**User Story:** As a user, I want long keys visible, so that I can read them.

#### Acceptance Criteria

1. WHILE a key does not fit its field, THE Flow SHALL widen the field up to a maximum, then wrap the text.

### Requirement 6: Saved-data version

**User Story:** As a user, I want to see the saved-data version, so that I know which format my project uses.

#### Acceptance Criteria

1. THE Flow SHALL show the current `schemaVersion` in the Project details dialog.

### Requirement 7: Breadcrumb opens editor

**User Story:** As a user, I want a breadcrumb click to open the component editor, so that I can edit it quickly.

#### Acceptance Criteria

1. WHEN a component entry in the breadcrumb is clicked, THE Flow SHALL navigate to that Level and open its definition editor.

### Requirement 8: Clipboard lifetime

**User Story:** As a user, I want copied items to stay available, so that a paste never silently fails.

#### Acceptance Criteria

1. THE Flow SHALL keep copied items until the next copy, with no timeout.
2. WHEN the page reloads, THE Flow SHALL restore the copied items.
3. IF a stored clipboard is unreadable, THEN THE Flow SHALL discard it and post a notice.

### Requirement 9: Diamond layout

**User Story:** As a user, I want a larger diamond with centred text, so that text fits.

#### Acceptance Criteria

1. THE Flow SHALL size a Diamond's minimum box to its text plus 30% extra padding.
2. THE Flow SHALL centre the text horizontally and vertically in a Diamond.

### Requirement 10: Link label editing

**User Story:** As a user, I want the link label editor visible, so that I can see what I type.

#### Acceptance Criteria

1. WHILE a link label is edited, THE Flow SHALL draw the editor above all nodes and links.

### Requirement 11: Box icon

**User Story:** As a user, I want no icon inside a Box, so that the Box is clean.

#### Acceptance Criteria

1. THE Flow SHALL not draw an icon inside a Box Shape.

### Requirement 12: Configuration preview

**User Story:** As a user, I want to hide the entry preview, so that a configuration node stays small.

#### Acceptance Criteria

1. THE Flow SHALL store a "show preview" flag per configuration, false by default.
2. WHILE the flag is false, THE Flow SHALL show the configuration's name and entry count instead of its entries.
3. WHILE the flag is true, THE Flow SHALL show the first 5 entries.

### Requirement 13: Context Menu

**User Story:** As a user, I want a right-click menu, so that I can reach actions fast.

#### Acceptance Criteria

1. WHEN a Placement is right-clicked, THE Flow SHALL show Rename, Edit, Duplicate, Copy, Delete, Find and Bring up one level.
2. WHEN a link is right-clicked, THE Flow SHALL show Edit label and Delete.
3. WHEN the canvas is right-clicked, THE Flow SHALL show Add resource and Paste.
4. WHILE a read-only view is on, THE Flow SHALL show no Context Menu.

### Requirement 14: Resource notes

**User Story:** As a user, I want a note on every Resource, so that I can record context.

#### Acceptance Criteria

1. THE Flow SHALL store a multi-line plain-text note per Resource and edit it in the Inspector.
2. WHILE a Resource has a non-empty note, THE Flow SHALL show a note icon on its Placements.

### Requirement 15: Artifact example

**User Story:** As a user, I want an example value on an artifact, so that its shape is clear.

#### Acceptance Criteria

1. THE Flow SHALL store a multi-line example string on artifacts and input objects and edit it in the Inspector.

### Requirement 16: Component assumptions

**User Story:** As a user, I want assumptions on a component, so that design rules stay visible.

#### Acceptance Criteria

1. THE Flow SHALL treat an assumption as an Annotation of kind assumption on a component Resource (see Requirement 33).

### Requirement 17: Config enums

**User Story:** As a user, I want an entry to list allowed values, so that options are documented.

#### Acceptance Criteria

1. THE Flow SHALL store an optional list of allowed values and an optional default per config entry.
2. IF a default is not in a non-empty allowed list, THEN THE Flow SHALL reject it.

### Requirement 18: Config format and sections

**User Story:** As a user, I want sections in `.ini` configurations, so that I can model them.

#### Acceptance Criteria

1. WHERE a configuration's format is `ini` or `toml`, THE Flow SHALL allow an optional section name per entry.
2. THE Flow SHALL list entries grouped by section in the entries dialog.

### Requirement 19: Save to a file

**User Story:** As a user, I want a file picker when saving, so that I choose where the file goes.

#### Acceptance Criteria

1. WHERE the browser supports the File System Access API, THE Flow SHALL ask for a file on the first Save and overwrite that file on later Saves.
2. WHERE the API is unsupported, THE Flow SHALL download the file as it does now.
3. THE Flow SHALL provide Save As, which always asks for a file.
4. IF the user cancels the picker, THEN THE Flow SHALL leave the project marked unsaved and post no error.

### Requirement 20: Delete confirmation

**User Story:** As a user, I want a confirmation for big deletions, so that I do not lose data by accident.

#### Acceptance Criteria

1. WHEN a component is deleted, THE Flow SHALL ask for confirmation if it contains at least one Placement.
2. WHEN a selection of at least 5 nodes is deleted, THE Flow SHALL ask for confirmation.
3. THE Flow SHALL state in the confirmation how many nodes and links are deleted.

### Requirement 22: Type formats and unions

**User Story:** As a user, I want types with a format, and ports with several types or None, so that I model data accurately.

#### Acceptance Criteria

1. THE Flow SHALL give each Data Type a kind of primitive, enum or struct.
2. WHERE a Data Type is an enum, THE Flow SHALL store its list of values.
3. WHERE a Data Type is a struct, THE Flow SHALL store its fields, each with a name and a Data Type.
4. IF a struct would contain itself, directly or through other structs, THEN THE Flow SHALL reject the change.
5. THE Flow SHALL allow a port, config entry or local variable to have several Data Types and a nullable flag, shown as `A | B` and `?`.
6. THE Flow SHALL refuse to remove a Data Type that any union or struct field uses.

### Requirement 23: Create type inline

**User Story:** As a user, I want to create a type where I pick one, so that I do not leave the form.

#### Acceptance Criteria

1. THE Flow SHALL offer "New type..." in every Data Type picker.
2. WHEN a name is entered, THE Flow SHALL create the type and select it.

### Requirement 24: Local variable types

**User Story:** As a user, I want local variables typed, so that they are as clear as artifacts.

#### Acceptance Criteria

1. THE Flow SHALL store Data Types, nullable flag and free-text format per local variable.

### Requirement 25: Exceptions as ports

**User Story:** As a user, I want to link from exceptions, so that error paths are drawn.

#### Acceptance Criteria

1. THE Flow SHALL offer each of a component's Exceptions as an output handle styled distinctly.
2. THE Flow SHALL offer each Exception as a port node inside the component that accepts links.
3. WHEN an Exception is removed from a component, THE Flow SHALL remove its links and port nodes in one undo step.
4. THE Flow SHALL load existing saves with Exceptions unchanged.

### Requirement 26: Log channels

**User Story:** As a user, I want log channels like exceptions, so that logging is modelled.

#### Acceptance Criteria

1. THE Flow SHALL provide a catalog of Log Channels and a per-component list of them.
2. THE Flow SHALL treat Log Channels exactly as Exceptions in Requirement 25.

### Requirement 27: Port visibility

**User Story:** As a user, I want a simple way to show and hide ports, so that I can control clutter.

#### Acceptance Criteria

1. THE Flow SHALL replace the port picker by a list of the component's ports, each with a show/hide toggle.
2. WHEN a toggle hides a port, THE Flow SHALL drop its port nodes and links in one undo step.

### Requirement 28: Port validation

**User Story:** As a user, I want a validation note on a port, so that rules are recorded.

#### Acceptance Criteria

1. THE Flow SHALL store a free-text validation note per input and output Port.

### Requirement 29: Links without ports

**User Story:** As a user, I want to link components before choosing ports, so that I can sketch quickly.

#### Acceptance Criteria

1. THE Flow SHALL accept a side handle as a link end on a component.
2. THE Flow SHALL draw a link with a side-handle end on a component dashed.

### Requirement 30: Bring up one level

**User Story:** As a user, I want to move nodes out of a component, so that I can reorganise.

#### Acceptance Criteria

1. WHEN Bring up one level is chosen, THE Flow SHALL move the selected nodes to the parent Level beside the component.
2. THE Flow SHALL drop links that cross the Level boundary and post their count.
3. IF the parent Level is a read-only view, THEN THE Flow SHALL do nothing.
4. THE Flow SHALL make the move one undo step.

### Requirement 31: Alignment

**User Story:** As a user, I want alignment tools, so that diagrams look tidy.

#### Acceptance Criteria

1. WHEN at least 2 nodes are selected, THE Flow SHALL offer align left, right, top, bottom, centre horizontally and centre vertically.
2. WHEN at least 3 nodes are selected, THE Flow SHALL offer distribute horizontally and vertically.
3. THE Flow SHALL apply an alignment as one undo step.

### Requirement 32: Snap alignment

**User Story:** As a user, I want straight arrows in snap mode, so that diagrams look clean.

#### Acceptance Criteria

1. WHILE Snap is on, THE Flow SHALL snap the centre of a node to the grid.

### Requirement 33: Annotations

**User Story:** As a user, I want to record decisions, issues and todos, so that design knowledge lives with the diagram.

#### Acceptance Criteria

1. THE Flow SHALL store Annotations with kind, text and status (open or done), attached to a Resource or Placement.
2. THE Flow SHALL list all Annotations in a panel, filterable by kind and status.
3. WHEN an Annotation is clicked in the panel, THE Flow SHALL reveal its target.
4. WHEN a target is deleted, THE Flow SHALL delete its Annotations in the same undo step.

### Requirement 34: Placement and Resource editing

**User Story:** As a user, I want to know when an edit affects other Placements, so that I do not change shared data by accident.

#### Acceptance Criteria

1. THE Flow SHALL split the Inspector into a "This placement" section and a "Shared resource" section.
2. THE Flow SHALL show in the Shared section the number of Placements of the Resource.

### Requirement 35: Frames

**User Story:** As a user, I want frames, so that I can group nodes visually.

#### Acceptance Criteria

1. THE Flow SHALL provide a Frame Shape with a title, drawn behind other nodes.
2. WHEN a Frame is moved, THE Flow SHALL move its member nodes.
3. WHEN a node is dropped inside a Frame, THE Flow SHALL make it a member.
4. WHEN a node is dragged out, THE Flow SHALL remove its membership.
5. WHEN a Frame is deleted, THE Flow SHALL keep its members.

### Requirement 36: Axis lock

**User Story:** As a user, I want to lock a drag to one axis, so that nodes stay aligned.

#### Acceptance Criteria

1. WHILE Shift is held during a node drag, THE Flow SHALL restrict the movement to the dominant axis.
2. WHILE Shift is held during a node drag, THE Flow SHALL draw guide lines to nodes aligned on an edge or centre.

### Requirement 37: Link selection

**User Story:** As a user, I want to select several links by box, so that I can act on them together.

#### Acceptance Criteria

1. WHEN Shift-drag on empty canvas ends, THE Flow SHALL select every node and link inside the box.

### Requirement 38: Directory

**User Story:** As a user, I want a Directory resource, so that I can model folders.

#### Acceptance Criteria

1. THE Flow SHALL provide a Directory Resource kind with a path field and side handles.
2. THE Flow SHALL list its member Artifacts and Directories, edited in a dialog.
3. IF a membership would form a cycle, THEN THE Flow SHALL reject it.
4. WHEN a member Resource is deleted, THE Flow SHALL remove it from the Directory.

### Requirement 39: Library

**User Story:** As a user, I want a Library resource, so that I can group components.

#### Acceptance Criteria

1. THE Flow SHALL provide a Library Resource kind with side handles that lists member components, edited in a dialog.
2. THE Flow SHALL make a member a reference to the same component Resource.
3. WHEN a member component is deleted, THE Flow SHALL remove it from the Library.

### Requirement 40: Writable local variables

**User Story:** As a user, I want links into local variables, so that I model assignment.

#### Acceptance Criteria

1. THE Flow SHALL give a local variable's port node both a source and a target handle.

### Requirement 41: Merged links

**User Story:** As a user, I want links to the same target to merge, so that the diagram is less busy.

#### Acceptance Criteria

1. WHERE several links in one Level end on the same target handle, THE Flow SHALL draw their final segment as one shared line.
2. THE Flow SHALL leave the stored links unchanged.

### Requirement 42: `.env` and `.ini` files

**User Story:** As a user, I want to import and export config files, so that I do not retype entries.

#### Acceptance Criteria

1. WHEN a `.env` or `.ini` file is imported, THE Flow SHALL create a configuration whose entries are its keys, values as defaults, and sections for `.ini`.
2. WHEN a configuration is exported, THE Flow SHALL write a `.env` or `.ini` file from its entries.
3. IF a line cannot be parsed, THEN THE Flow SHALL skip it and report the line count skipped.
4. THE Flow SHALL round-trip entries through export then import.
5. THE Flow SHALL mark a config entry as the definition of an Environment Variable when it names the same variable.

### Requirement 43: Transform a Resource

**User Story:** As a user, I want to change a Resource's kind, so that I do not recreate it.

#### Acceptance Criteria

1. WHEN a non-component Resource is transformed, THE Flow SHALL change its kind and keep its name, note and, where valid, format and type.
2. THE Flow SHALL list the dropped fields in a confirmation before applying.
3. THE Flow SHALL keep links valid for the new kind and drop the others.
4. IF the Resource is a component, THEN THE Flow SHALL refuse.
5. THE Flow SHALL apply the transform as one undo step.

### Requirement 44: Import

**User Story:** As a user, I want to import another project's components, so that I can reuse them.

#### Acceptance Criteria

1. WHEN a project file is imported, THE Flow SHALL copy the chosen components, their contents and used types into the project with new ids.
2. THE Flow SHALL store the source project name on each imported component.
3. IF the file is corrupt, THEN THE Flow SHALL change nothing and post the reason.
