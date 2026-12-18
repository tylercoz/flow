# New Features Spec (draft)

Source: `Flow.md`, unchecked items only. Checked items are treated as done.
Ordered from easiest to hardest. Each feature has questions. A suggested default is in *italics*, so you can answer "default" to accept it.

Cross-cutting rules that apply to every feature (from `structure.md`):
- Any snapshot shape change must load older saves (missing field loads as empty) and gets a test with an older-shape snapshot.
- `docs/diagrams/` is updated when structure changes.
- Build, test and lint pass before a feature is done.

Difficulty key: **S** = small UI or one-file change. **M** = new field in the model plus UI. **L** = new concept touching several layers. **XL** = architectural, needs a design first.

---

## Tier 1: Small UI changes (S)

### 1. Catalog sorted alphabetically
- Q1.1: Case-insensitive sort? *Yes.*
- Q1.2: Does "Catalog" mean the component catalog dialog only (`CatalogDialog`), or also the Resources panel? *Catalog dialog only.*

### 2. Increase max zoom-out
- Q2.1: What minimum zoom do you want? React Flow's default is 0.5. *0.1.*

### 3. Artifact with no name uses its type name
- Q3.1: Is the name stored (copied at creation) or derived at display time, so it follows type renames? *Derived at display time, name field stays empty.*
- Q3.2: Applies to `input-object` too, since it is also typed? *Yes.*

### 4. Config entries: Enter starts a new entry
- Q4.1: Enter in the last entry's field adds a new row and focuses its key. Enter in a middle row: insert below, or only move focus to the next row? *Insert below.*
- Q4.2: Should Enter on an empty last row do nothing, to avoid piling up blanks? *Yes.*

### 5. Config entry key grows when text doesn't fit
- Q5.1: Auto-grow the input's width, or wrap to multiple lines (textarea)? *Grow width up to a max, then wrap.*

### 6. Database: show current schema version
- Q6.1: Which "schema" is this? Option A: the app's saved-data `schemaVersion` (shown in the UI, e.g. in the project menu). Option B: a schema version of a Database resource on the canvas (a per-resource field you type in). These are very different. *Which one?*
- Q6.2: For option B, is it a free-text field ("v12") or a number?

### 7. Breadcrumb: clicking a file opens its property editor
- Q7.1: "File" means a component (the breadcrumb path is component levels)? Does the click still navigate to that level, or only open the editor? *Navigate and open the editor.*
- Q7.2: Which editor opens: `ComponentDefinitionDialog`?

### 8. Copy and paste has no expiry
- Q8.1: Where is the clipboard held now (memory, `localStorage`, system clipboard)? I will check in code. If it is in memory only, it already never expires but is lost on reload. Should it survive reload? *Yes, in `localStorage`, no expiry.*
- Q8.2: Should it work across projects?

### 9. Diamonds: bigger, text centered
- Q9.1: Which node is the "diamond"? I assume the `input-object`/decision shape in `ShapeNode`. Please confirm which one.
- Q9.2: Larger by how much? *Wrap the text with about 30% more padding, and grow with text.*

### 10. Link label is obscured while editing
- Q10.1: When is the label obscured: the edit input renders under a node or another edge? *Render the editor in a top-layer label overlay (React Flow `EdgeLabelRenderer`) with a high z-index.* Please say if that is not the cause.

### 11. Remove "the box in the box"
- Q11.1: I can't tell which box this is. Is it the inner border/frame inside a component node when it is drawn, or the child-diagram preview inside a component? A screenshot or exact description would help.

### 12. Configuration: "don't display first 5 entries, don't display any"
- Q12.1: Today a configuration node shows a preview of its first 5 entries (`configPreview.ts`). Do you want (a) no preview at all, (b) a toggle per node, or (c) a global setting? *(b), default off.*
- Q12.2: If off, what does the node show instead? *Name and entry count.*

### 13. Right-click context menu
- Q13.1: Targets: placements, ports, links, canvas background? *Placements, links, canvas.*
- Q13.2: Items per target. Proposed: placement = Rename, Edit, Duplicate, Copy, Delete, Find in canvas, Bring up one level. Link = Edit label, Delete. Canvas = Add resource, Paste. Confirm or edit.

---

## Tier 2: Model field plus UI (M)

### 14. Notes for every Resource
- Q14.1: Free text, multi-line, plain text, or Markdown? *Plain multi-line.*
- Q14.2: Does a note live on the Resource (shared by all placements) or the Placement? Note that you also have "separation for editing a placement vs. a resource" open. *Resource.*
- Q14.3: Show an indicator on the node when a note exists? *Yes, small icon.*

### 15. Artifact: store an example of what it holds
- Q15.1: Is this the same as the note (item 14), or a separate field? *Separate field `example`, multi-line, monospace.*
- Q15.2: Only artifacts, or also input-object and configuration? *Artifact and input-object.*

### 16. Component "Assumptions"
- Q16.1: A list of short text items on the component definition? Or free text? *List of text items.*
- Q16.2: Are these the same concept as "Design Decisions" (item 33)? See the merge proposal there.

### 17. Config entries: enum options
- Q17.1: Is the enum set per entry (entry has a list of allowed values), or a reusable enum Data Type (ties to item 24 "Types have format")? *Per-entry first, and revisit when types get a format.*
- Q17.2: Is there a default/selected value, or only the allowed values?

### 18. Config: format specifiers and `.ini` sections
- Q18.1: Format options to support: `.env`, `.ini`, `.json`, `.yaml`, `.toml`? Today `format` is free text. *Keep free text, but sections are enabled when format is `ini` or `toml`.*
- Q18.2: Section model: an entry has an optional `section` string, or sections are grouping rows that contain entries? *Optional `section` string per entry, rendered grouped.*
- Q18.3: Does item "add support for .ini / .env files" (Tier 3, item 41) mean importing from a file, or only describing the format?

### 19. Saving: open a file picker
- Q19.1: The File System Access API (`showSaveFilePicker`) works in Chrome and Edge only, not Firefox or Safari. Is falling back to the current download acceptable? *Yes.*
- Q19.2: Remember the file handle so "Save" overwrites the same file silently, with "Save As" for a new one? *Yes.*

### 20. Safer deletion of components with many children
- Q20.1: `DeleteFlow` exists. What was removed that you want back? I need the old rule. *Confirm when a component contains 1 or more placements, and the dialog lists counts.*
- Q20.2: Should deleting also apply to multi-select deletes of many items? *Yes, threshold 5 total.*
- Q20.3: Is undo enough protection for you, or do you want the confirm regardless?

### 21. "Output should just be the return type"
- Q21.1: I don't understand this one. Which "output"? Options: (a) a component has a single return value instead of a list of output ports, (b) the output port shows only its type and not the name, (c) something else.
- If (a): this removes multiple outputs, which is a breaking model change. Please confirm.

### 22. Types get a "format" (enum, struct) and multi-type / None
- Q22.1: Is "format" a kind (`primitive | enum | struct`) with a body (enum values, struct fields)? *Yes: `kind` plus `values: string[]` or `fields: {name, typeId}[]`.*
- Q22.2: Multiple types: is it a union (`A | B`) on a port/entry, stored as `typeIds: string[]`? *Yes.*
- Q22.3: "Potentially None": a checkbox `nullable` on the port/entry, rendered as `T?`. Is that right, or do you want `None` as one of the union members? *Checkbox.*
- Q22.4: Struct fields referencing other types create a cycle risk. Allow self-reference? *Block cycles, same as component reference cycles.*
- Note: this changes `typeId` to `typeIds` on ports, config entries, artifacts. It needs a migration. This is the largest item in this tier.

### 23. Custom data type from the artifact creation form
- Q23.1: A "New type..." option at the bottom of the type dropdown with an inline name field? *Yes.*
- Q23.2: Everywhere a type is picked (ports, entries), or only artifacts? *Everywhere, one shared picker.*

### 24. Local variables: type and format
- Q24.1: Same fields as an artifact (type, format)? *Type plus free-text format.*
- Q24.2: Writable local variables are item 40.

### 25. Exceptions reachable like other ports
- Q25.1: Do exceptions become real output ports on the component (with a distinct style), so Links can start from them? *Yes, kind `exception` ports.*
- Q25.2: Should a Link from an exception port be restricted to certain targets? *No.*
- Q25.3: Existing exception types migrate to ports automatically, or both coexist? *Migrate.*

### 26. Logging, similar to exceptions
- Q26.1: A component lists "log channels" (e.g. `info`, `audit`) that appear as output ports, mirroring exceptions? *Yes.*
- Q26.2: Or is it a list of log message types (name plus level) only for documentation? Which one?
- Q26.3: Should logging and exceptions share one "side channel" implementation? *Yes, to avoid two copies.*

### 27. Ports: fix hide / new UI
- Q27.1: What is wrong with hide today? Please describe the failing behavior.
- Q27.2: What should the new UI look like? Options: a per-component "Show ports" toggle, per-port visibility, or a collapsed ports strip.

### 28. Mark input and output "validation" on ports
- Q28.1: A per-port free-text validation rule (e.g. "non-empty, max 255 chars"), or a flag "validated: yes/no"? *Free-text `validation` string.*
- Q28.2: Does it apply to input ports only, or both? *Both.*

### 29. Optional use of ports (quick dev)
- Q29.1: Meaning: let a Link connect directly to a component without choosing a port. Is that right?
- Q29.2: If so, does a port-less link represent "unspecified, assign a port later"? Does it need a visual marker (dashed)? *Yes, dashed.*
- Q29.3: Which handle does it attach to? The existing four side handles?

### 30. Bring a component up one level
- Q30.1: Move the selected placements to the parent diagram, placed next to the component that contained them? *Yes.*
- Q30.2: What happens to Links that cross the boundary (to the component's ports)? *Drop those links, show a notice with the count.*
- Q30.3: Is it a move (removes from child)? Note that the child diagram is shared by every placement of that component. *Move, and warn about shared instances.*

### 31. Alignment tools
- Q31.1: Operations: align left, right, top, bottom, center horizontally and vertically, distribute evenly? *All eight.*
- Q31.2: Shown where: selection toolbar or the context menu (item 13)? *Both.*

### 32. Snap mode: straight arrows
- Q32.1: Does "not straight" mean edges between two nodes whose handles are not on the same coordinate? Snap aligns node corners to the grid but nodes have different sizes, so handle midpoints don't align. *Snap node centers instead of top-left corners.* Is that acceptable?
- Q32.2: Grid size now? Keep it?

---

## Tier 3: New concept touching several layers (L)

### 33. Design decision, open issue and TODO tracking
Flow.md has five related items: "record architectural decisions, edge cases", "track: this will need to change to this", "track: this is an open issue", "track TODO items", and component "Assumptions" (item 16).
**Proposal:** one new `annotation` concept, a record with `kind` (`decision | issue | todo | change | edge-case | assumption`), `text`, `status` (`open | done`), attached to a Resource or Placement. One list panel shows all annotations, filterable by kind and status.
- Q33.1: Do you accept merging these into one concept instead of five features? *Yes.*
- Q33.2: Attached to a resource, a placement, a link, or free-floating on the canvas? *Resource or placement.*
- Q33.3: Fields beyond text and status: date, author, link to another annotation? *None.*
- Q33.4: If merged, notes (item 14) and assumptions (item 16) also become annotation kinds. Do you want that, or keep them as separate fields? *Keep notes separate, fold assumptions in.*

### 34. Placement vs. Resource editing separation
- Q34.1: Today an edit in the inspector changes the shared Resource. What do you want: two tabs ("This placement" / "Shared resource"), or an "Edit shared" warning when the resource has multiple placements? *Two sections in the inspector with a count of placements.*
- Q34.2: Which fields are per-placement (position, size, label override?) and which per-resource?

### 35. Groups / frames
- Q35.1: A visual rectangle on the canvas (like a Figma frame) that moves its contained nodes, without any model meaning? *Yes.*
- Q35.2: Is it a new resource kind (`frame`) with a title and color, drawn behind others? *Yes.*
- Q35.3: Containment is by geometry (nodes whose bounds are inside) or explicit parenting? *Explicit: nodes dropped in become members.*
- Q35.4: Can frames be collapsed? *No.*

### 36. Ruler mode and axis lock
- Q36.1: Is shift-drag axis lock enough, or do you also want visible ruler guides and measurement? *Axis lock plus alignment guide lines only.*
- Q36.2: Should "ruler mode" be a toggle in the toolbar, or active only while shift is held? *Hold shift.*

### 37. Shift-drag to box-select multiple nodes
- Q37.1: Box select for all nodes and links, or only link nodes? React Flow supports box select with shift by default (`selectionKeyCode`). Is there a conflict with shift-drag axis lock (item 36)? Shift-drag on empty canvas selects, on a node locks axis. *Acceptable?*
- Q37.2: By "link nodes" do you mean edges (links) specifically?

### 38. New resource kind: Directory
- Q38.1: What does it hold: a list of child resources (artifacts, configurations, other directories), shown as a tree inside the node? *A name plus a list of references to artifacts/directories, edited in a dialog.*
- Q38.2: Can a Link target a directory? *Yes, same side handles.*
- Q38.3: A path string such as `helix/`? That ties to your "files should start with helix/" assumption. *Yes, `path` field.*

### 39. New resource kind: Library (stores components)
- Q39.1: Is a library a named collection of component definitions that can be reused across projects, or just a folder of components inside one project? *Within one project first.*
- Q39.2: Does placing a component from a library create a shared reference (changes propagate) or a copy? *Shared reference, same as components today.*
- Q39.3: Relationship to imports/includes (item 42)? Possibly the same feature. See there.

### 40. Writable local variables
- Q40.1: Local variables get an input port-like handle so a Link can write into them? *Yes, target handle on the variable's node inside the component.*
- Q40.2: Do they already appear as nodes inside the component the way env variables do? I'll check in code.
- Q40.3: Should a variable be read and write on the same node (both handles)? *Yes.*

### 41. Links can merge into each other
- Q41.1: Intended behavior: two links that go to the same target combine into one shared line (like a bus), with branch points. Is that right?
- Q41.2: Does it need real branch nodes in the model (a junction), or a purely visual bundling of the last segment? *Visual bundling only.*
- Q41.3: Should the branch carry its own label?

### 42. `.ini` / `.env` support and "definitions vs placements"
- Q42.1: Import: parse a `.env` or `.ini` file and create a configuration resource with entries? *Yes, import only, no export.*
- Q42.2: Export: also write a `.env`/`.ini` from a configuration? *Yes, small, cheap to add.*
- Q42.3: "How do we say this thing defines the env variable?": a configuration entry would be marked as the *definition* of an env variable, and component env variable usages are *placements*? Please describe the intended relationship with an example.

### 43. Transform a resource into another kind
- Q43.1: Which conversions make sense? For example artifact to configuration, artifact to database. Typed to untyped loses the type. *Any kind to any kind, keeping the name, notes, and format where valid, and listing the fields that will be dropped in a confirm dialog.*
- Q43.2: Links: keep those that are still valid for the new kind's handles, drop the rest? *Yes.*
- Q43.3: Can a component be transformed? That is risky because it has a definition and child diagram. *Not allowed for components.*

### 44. Imports / includes
- Q44.1: Meaning: include another project file's components or resources in this project (live link) or copy them in (snapshot)? *Copy-in, with a source reference label.*
- Q44.2: Is this the same as Library (item 39)?
- Q44.3: ID collisions on import. *Regenerate all ids on import.*

---

## Tier 4: Architectural (XL), need a design before code

These need an explicit decision from you before I write anything, per the engineering-conduct rule.

### 45. Views support
- Q45.1: `ViewState` and a view selector already exist for read-only views. What is missing: saved custom views (a named subset of placements and a viewport), filtered views (only show kind X), or something else?
- Q45.2: Are views per-project and stored in the snapshot?

### 46. Workflows support
- Q46.1: What is a workflow compared to a diagram? A sequence of steps through components (an ordered path highlighted over the diagram), or a separate diagram type with steps and branches?
- Q46.2: Related to loops/recursion (item 47)?
- Q46.3: Is it documentation only, or should it be executable/simulated? *Documentation only.*

### 47. Modeling loops and recursion
- Q47.1: Loops: a link back to an earlier component is already possible? Do you want a "loop" marker on a link (e.g. "for each item")? Recursion: a component containing a placement of itself is blocked today by the reference-cycle check. Do you want that allowed, flagged as "recursive"?
- *Proposal:* allow self-reference only through an explicit "recursive" flag on the placement, and add a `repeat` label on links. Do you accept?

### 48. AI-readable export
- Q48.1: What format: JSON of the snapshot (already exists), a Markdown document (components, ports, links in prose), or a structured spec designed for a coding agent? *Markdown plus the JSON.*
- Q48.2: One export for the whole project or per component? *Both, with a per-component option.*
- Q48.3: Should I include a `docs/` or steering file that tells Kiro how to read it?

### 49. "Get rid of files altogether"
- This is a design question, not a feature. Components already act as the container. I recommend not acting on this until items 38 (Directory) and 39 (Library) are decided, because they change what "file" means in the model.
- Q49.1: Is this a rename (files become "components" in the UI) or removing a concept from the model? *Please decide; no work is planned until you do.*

---

## Open decisions about scope

- Q50.1: Implement everything in one go, or tier by tier with a build/test/lint check after each tier? *Tier by tier.*
- Q50.2: Should tier 4 be excluded from the first pass? *Yes.*
- Q50.3: Suggested order inside tier 2: 22 (types) is the biggest model change and touches 17, 23, 24, 25. Do it first inside the tier, or last? *First.*
