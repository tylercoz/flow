# Requirements Document

## Introduction

A new app in `dsl/` where a text DSL is the only source of a Flow diagram. The chart updates live as the text changes. LLMs are the main authors. The canvas is read-only and positions come from auto-layout. The existing `src/` app is not changed.

## Glossary

- **DSL text**: the project's source, one string.
- **Chart**: the read-only React Flow view of the compiled project.
- **Diagnostic**: an error or warning with a line, column and message.
- **Last good chart**: the chart built from the most recent DSL text that had no errors.

## Requirements

### Requirement 1: App and project
1. THE app SHALL live in `dsl/` with its own `package.json`, build, test and lint commands, and SHALL not import from the root `src/`.
2. THE app SHALL hold one DSL text per project and derive the whole chart from it.
3. WHEN no saved text exists, THE app SHALL load a starter example.

### Requirement 2: Resources
1. THE DSL SHALL declare a resource of each kind: database, repository, artifact, user, input-object, component, text, configuration, directory, library.
2. EACH resource SHALL have a unique identifier, an optional display name (default: the identifier) and an optional note.
3. THE DSL SHALL set each kind's own fields: type, format, example, remote, path, members, preview flag.

### Requirement 3: Types and catalogs
1. THE DSL SHALL declare types as primitive, enum (values) or struct (fields).
2. THE DSL SHALL accept a union and a nullable flag wherever a port, config entry or local variable has a type.
3. WHEN a type, exception, log channel or env variable is used but not declared, THE compiler SHALL declare it (a type as primitive).
4. THE built-in types `number`, `string` and `boolean` SHALL always exist.

### Requirement 4: Components
1. THE DSL SHALL declare a component's input and output ports with type, `optional`, `multiple` and `validate`.
2. THE DSL SHALL list a component's exceptions, log channels, env variables, configurations and local variables (type, format).
3. THE DSL SHALL declare a component's diagram inside the component.
4. Handle names within one component SHALL be unique.

### Requirement 5: Configuration entries
1. THE DSL SHALL declare entries with key, types, nullable, note, options, default, section and a defined env variable.
2. THE compiler SHALL report the domain's entry rules (default inside options) as diagnostics.

### Requirement 6: Diagrams and placement
1. THE DSL SHALL declare named top-level diagrams; the first is the root.
2. IF no diagram is declared, THEN THE compiler SHALL create an empty root diagram.
3. WHEN a resource is named in a diagram, THE compiler SHALL place it there once.
4. THE DSL SHALL place a resource again under an alias.
5. THE DSL SHALL declare box, diamond and frame shapes; a frame lists its members, and a node belongs to at most one frame.

### Requirement 7: Links
1. THE DSL SHALL declare a link from a source end to a target end with an optional label.
2. AN end SHALL be a node, or a node and a handle (`Auth.token`).
3. WHEN a component end names no handle, THE compiler SHALL use a side handle and the chart SHALL draw the link dashed.
4. THE keyword `self` SHALL name a port node of the component whose diagram is being declared.
5. THE compiler SHALL report the domain's link and cycle rules as diagnostics.

### Requirement 8: Annotations
1. THE DSL SHALL attach an annotation of kind decision, issue, todo, change, edge-case or assumption, with text and an optional `done`, to a resource or a placement.

### Requirement 9: Port nodes
1. IN a component's diagram, THE chart SHALL show a node for every input and output port.
2. IN a component's diagram, THE chart SHALL show a node for every other handle only when a link uses it.

### Requirement 10: Lexical rules
1. THE DSL SHALL ignore whitespace and newlines between tokens.
2. THE DSL SHALL support `//` and `/* */` comments, quoted strings with escapes, and triple-quoted multi-line strings.

### Requirement 11: Compilation
1. WHEN the DSL text changes, THE app SHALL compile it into a workspace through the domain API.
2. THE same text SHALL always give the same workspace.
3. AN item that is unchanged by an edit SHALL keep its id.
4. THE compiler SHALL never throw on any input.

### Requirement 12: Diagnostics
1. THE app SHALL report every error of the earliest failing stage, each with line, column and message: lexical and syntax errors together, then name and rule errors once the text parses.
2. WHILE the text has errors, THE chart SHALL show the last good chart.
3. THE parser SHALL recover at the next statement so one error does not hide the rest.

### Requirement 13: Layout
1. THE app SHALL place every node of the shown diagram without overlap, flowing left to right.
2. THE same diagram SHALL always get the same layout.
3. IN a component's diagram, input, environment and configuration port nodes SHALL sit in the first layer, and output, exception and log port nodes in the last.
4. THE app SHALL size a frame around its members.
5. THE layout SHALL use the rendered node sizes.
6. A link SHALL leave its source on the right side and enter its target on the left side.
7. WHEN the diagram changes, THE app SHALL lay it out within 300 ms of the last edit without blocking typing, and move nodes with a transition.

### Requirement 14: Read-only chart
1. THE chart SHALL not allow moving, resizing, creating, deleting or editing nodes or links.
2. THE chart SHALL allow pan, zoom (down to 0.1) and selection.
3. THE chart SHALL draw what `src/` draws today: kind icons, notes icon, configuration preview, type names, merged links, link labels, dashed side links.
4. WHEN a component is double-clicked, THE chart SHALL open its diagram, with a breadcrumb and tabs for the top-level diagrams.
5. THE app SHALL restore each diagram's pan and zoom after an edit.
6. IF the open component no longer exists after an edit, THEN THE app SHALL go to the nearest existing level.

### Requirement 15: Editor
1. THE app SHALL show the DSL text in a Monaco editor beside the chart, with syntax highlighting.
2. THE app SHALL mark each diagnostic in the editor and list them in a panel.
3. THE app SHALL bundle Monaco locally, so it works offline.

### Requirement 16: Files
1. THE app SHALL save the DSL text to browser storage within 1 second of a change.
2. THE app SHALL download the text as a `.flow` file.
3. WHEN a text file is imported, THE app SHALL replace the project text with it, after confirmation if the current text is not empty.
4. THE app SHALL offer New project, which replaces the text with the starter example after the same confirmation.

### Requirement 17: LLM guide
1. THE repo SHALL contain `dsl/docs/flow-dsl-guide.md`, written for an LLM, with the grammar, rules and examples.
2. EVERY example marked as valid in the guide SHALL compile without diagnostics, checked by a test.
3. THE guide's examples together SHALL use every statement form.

### Requirement 18: Compatibility and documentation
1. A later grammar change SHALL still accept earlier valid DSL text; each such change adds a test with older text.
2. THE project SHALL update the steering files and `docs/diagrams/` to describe `dsl/`.
