# Code DSL design

Design for the model change in `code-model.md`. Old saves and old DSL text are dropped. The DSL stays hand-editable. A parser fills a fact list; a printer prints it as DSL; the compiler reads the DSL back into the same fact list; the chart draws it.

```
Rust source -> parser -> FactList -> hiding -> printer -> DSL text -> Lexer/Parser/Binder/Compiler -> FactList -> layout -> chart
```

## 1. Grammar

One full example (Rust, one crate):

```flow
crate flow_core edition "2021" lang rust file "src/lib.rs" lines 1-90 {
  module graph pub file "src/graph.rs" lines 1-80 doc "The graph store" {
    struct Graph pub lines 5-9 doc "Nodes and links" {
      field nodes : "Vec<Node>"
    }
    impl "Graph" lines 11-40 {
      method add_node pub lines 13-20 self "&mut self" (n : "Node") -> "NodeId" doc "Adds a node"
      method check lines 22-30 self "&self" -> "Result<(), GraphError>"
    }
    function build pub async lines 42-55 (src : "&str") -> "Graph"
    function t_add lines 60-70 test
  }
}
external serde
link "flow_core::graph::build" -> "flow_core::graph::<Graph>::add_node" calls proven at "src/graph.rs":48
link "flow_core::graph::<Graph>::check" -> "flow_core::graph::<Graph>::add_node" calls approximate at "src/graph.rs":25
link "flow_core::graph" -> "serde" imports proven at "src/graph.rs":1
```

A node's id is built from the nesting (code-model 2); it is never written, except in `link`.

EBNF (every FactList field has a slot, so print then compile gives the same list):

```
file     = { node | external | link | problem } ;
node     = kind NAME|STRING { fact } [ "{" { member } "}" ] ;
member   = node | "field" NAME ":" STRING
         | "variant" NAME [ "{" { "field" NAME ":" STRING } "}" ]
         | ( "const" | "static" | "type" ) NAME ":" STRING [ "line" NUM ]
         | "signature" NAME [ "(" [ param { "," param } ] ")" ] [ "->" STRING ] ;
kind     = "crate" | "module" | "struct" | "enum" | "trait" | "impl" | "function" | "method" ;
fact     = vis | "async" | "unsafe" | "test" | "panics" | "edition" STRING | "lang" NAME
         | "file" STRING | "lines" NUM "-" NUM | "doc" STRING | "attr" STRING
         | "self" STRING | "for" STRING | "(" [ param { "," param } ] ")" | "->" STRING ;
vis      = "pub" | "pub(crate)" | "pub(super)" | "pub(in" STRING ")" ;   (* none = private *)
param    = NAME ":" STRING ;
external = "external" NAME ;
link     = "link" STRING "->" STRING LKIND CERT [ "at" STRING ":" NUM ] [ "count" NUM ] ;
problem  = "problem" STRING [ "at" STRING [ ":" NUM ] ] ;
LKIND    = "imports" | "uses" | "implements" | "calls" | "returns-error" ;
CERT     = "proven" | "approximate" ;
```

Rules:

- Facts may come in any order. Strings hold type text, so the DSL never parses Rust types.
- Legal children per kind come from the language profile (code-model 8), not from the grammar. The compiler reports an illegal child as a problem.
- Whitespace, comments and `"..."` strings are as today (`Lexer.ts` stays).
- `impl "Graph" for "Display"`: the string after `impl` is the target type; `for` (the trait) is optional. The id is `<Graph as Display>`.
- A `variant` with fields holds `field` lines in braces (a tuple field is named `0`, `1`, ...).
- `const`, `static` and `type` set the form of a module's const entry; `line` is its source line (default 0).
- `signature` lines inside a trait list its method signatures; they are not nodes.
- `at` without a file means file `""` and line 0; `count` is absent (meaning 1) unless written. A `problem` without `at` has file `""` and line null; `at "f"` without a number has line null.
- `pub(in "path")` reads, but a FactList holds no path, so the path is dropped (known limit).
- `lines` default to `0-0`. A node without `file` takes its parent's file. A child of a `test` node is a test.
## 2. Domain model

| Today in `dsl/src/domain` | After | Note |
| --- | --- | --- |
| `Workspace`, `Diagram`, `DiagramGraph`, `WorkspaceSnapshot*` | **Go.** New `FactList` | Plain data plus pure functions; no edit methods. |
| `Resource*`, `ComponentDefinition`, `Placement*`, `Port`, `Shape`, `Annotation*`, `ExceptionType`, `SideChannel`, `LogChannel`, `EnvironmentVariable`, `LocalVariable`, `ConfigEntry*`, `TestBlock`, `TypeShapeRules`, `LinkRules` | **Go** | Code-model 6. |
| `DataType`, `TypeExpression`, `Catalog` | **Change** | Catalog is built from struct and enum nodes. |
| `Link` | **Change** | `from`, `to`, `kind`, `certainty`, `at` (file, line). No ports. |
| `Navigator` | **Change** | Steps through container ids. |
| `History`, `EditLock`, `Notifier`, `ObservableStore`, `ChangeSignal`, `Scheduler`, `IdGenerator`, `DomainError`, `Viewport`, `ViewState`, `NodeBounds` | **Stay** | `History` snapshots chart settings (hiding, collapse), not the model. |
| new `HideSettings`, new `Profile` | **Add** | Settings are saved per project. Profile = per-language kind table. |

`FactList`:

| Field | Holds |
| --- | --- |
| `language`, `rootId` | `rust`; the crate id |
| `nodes` | map id to `{ id, kind, name, parentId, children[], vis, isTest, file, lines, doc, attrs, facts }` (`facts` = fields, variants, params, return, self form, consts, `mayPanic`) |
| `externals` | names of leaf nodes outside the crate |
| `links` | list of `{ from, to, kind, certainty, file, line }` |
| `problems` | parse notes (missing `mod` file, failed file) |

A `Workspace` maps to a `FactList` one to one: the text is the saved form, the `FactList` is its compiled value. Parser output, compiler output and printer input are the same type.

**Nested levels.** A node with children (crate, module, impl) is a container. One chart level exists per container: its nodes are its children. Links are drawn at the level where both ends are shown; a link whose ends sit in different containers is lifted to the nearest common container and drawn between the two child nodes that hold the ends (counted when merged; `LinkMerger` does this). A node with no children has no open button.

## 3. Compile path

| Stage | File(s) in `dsl/src/language` | Fate |
| --- | --- | --- |
| Lexer | `Lexer.ts` | **Stays.** Add the new keywords, `->`, `-`, `:` already lexed. |
| Parser | `Parser.ts`, `Ast.ts` | **Rewritten** to the EBNF above. |
| Binder | `Binder.ts`, `ScopedIdGenerator.ts` | **Rewritten:** builds ids from nesting, resolves link ids, reports unknown ids and duplicates (`#2`). |
| Compiler | `Compiler.ts`, `compileSource.ts` | **Rewritten:** emits `FactList`. `compileProject` stays as the entry point. |
| diagnostics | `diagnostics.ts` | **Stays.** |
| Layout | `layout/` | **Stays** (ELK, worker). `LayoutGraphBuilder`, `NodeSizes`, `PortCopies` change: no ports, sizes by kind. |
| Chart | `view/` | See 4. |

New code, outside `language/`: `parsers/rust/` (source to `FactList`; code-model names `syn`, but the browser has no `syn`, so use tree-sitter WASM) and `printer/` (`FactList` to text).

## 4. Hiding and the chart

**Hiding runs on the `FactList`, before layout and chart, and never in the printer.** The printer prints everything, so the text is complete and stable. A pure function `applyHiding(factList, HideSettings) -> FactList` returns a smaller list (links already folded and merged). Reasons: the view stays dumb; rules are testable without React; collapse and depth fold links the same way in one place.

| Chart element | Look |
| --- | --- |
| Kind | Icon and a small kind label from the profile. Shape: crate and module = box with open button; struct, enum, trait = box; impl = box with `impl` label; function, method = box with `fn` label. Colour per kind. |
| Visibility | `pub` plain; `pub(...)` thin outline with the scope text; private = dim text. |
| Test | Dotted outline (only visible when "hide tests" is off). |
| Approximate link | Dashed line. Proven = solid. Merged link: dashed only when all merged links are approximate. |
| Link kind | Label text (`calls`, `imports`); `LinkMerger` adds a count. |
| External node | Small grey node with a double border, no open button, one per external name. |
| Info panel | Shows file, lines, doc, params, attrs; file and line are text for now. |

## 5. Work items for wave 2

Each item owns its files; no file belongs to two items. `Land` is the order; items in one wave run in parallel.

| # | Item | Owns | Needs | Wave | Min |
| --- | --- | --- | --- | --- | --- |
| A | Fact model: `FactList`, `Profile`, id builder, `HideSettings` types | `dsl/src/domain/facts/*` (new) | none | 1 | 50 |
| B | DSL front end: Lexer keywords, Parser, Binder, Compiler, diagnostics | `dsl/src/language/*` (replace old tests) | A | 2 | 90 |
| C | Printer and round-trip test | `dsl/src/printer/*` (new) | A | 2 | 45 |
| D | Hiding rules `applyHiding` and link folding | `dsl/src/hiding/*` (new) | A | 2 | 60 |
| E | Rust reader (tree-sitter WASM, ids, links, certainty) | `dsl/src/parsers/rust/*` (new) | A | 2 | 120 |
| F | Layout without ports, sizes by kind | `dsl/src/layout/*` | A | 3 | 45 |
| G | Chart: projector, node and link looks, info panel, Types panel, hiding controls | `dsl/src/view/*`, `dsl/src/index.css` | A, D (B for text) | 3 | 120 |
| H | App shell: storage, starter text, project files, "open Rust folder" button | `dsl/src/app/*` | B, C, E | 3 | 60 |
| I | Delete old domain files, old tests, `compatibility.test.ts`; fix `Navigator`, `History` | old files in `dsl/src/domain/*` (not `facts/`) | B, F, G, H merged | 4 | 40 |
| J | Browser tests and docs: e2e, `flow-dsl-guide.md` (new grammar; its test must pass), `README.md`, `docs/diagrams/` | `dsl/e2e/*`, `dsl/docs/flow-dsl-guide.md`, `dsl/README.md`, `docs/diagrams/*` | G, H | 4 | 60 |

Order: A, then B/C/D/E together, then F/G/H together, then I, then J. Total about 690 minutes of work; about 360 minutes on the longest path (A, B, G, I, J) if items in a wave run in parallel.

Risks: `syn` has no browser build, so E uses tree-sitter (a different tree, same facts); the build breaks between B and I because old and new code coexist, so I land B to H on a branch that keeps old files until I.
