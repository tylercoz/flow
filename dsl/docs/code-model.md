# Code model (Rust)

A parser reads Rust and fills a typed fact list. A small printer turns the list into Flow DSL. The chart draws the DSL. Parser: tree-sitter (syntax only, no compiler; `syn` was the first plan, but the browser has no `syn`). Old saves and hand-drawn diagrams are not kept.

## 1. Kinds

Each row says: what the node holds, what it may contain, and the Rust syntax it comes from. A node with "none" in Contains has no inside (no open button).

| Kind | Holds | Contains | From (syntax) |
| --- | --- | --- | --- |
| crate (root; neutral kind `package`, see 8) | name, edition, language | modules, items | one `Cargo.toml` package; root is `lib.rs` or `main.rs` |
| module | name, consts (see below) | modules, items | `ItemMod`, and a file `foo.rs` or `foo/mod.rs` named by `mod foo;` |
| struct | name, fields (name, type text) | none (methods live in its impls) | `ItemStruct` |
| enum | name, variants (name, fields) | none | `ItemEnum` |
| trait | name, method signatures | none (signatures are listed, not nodes) | `ItemTrait` |
| impl | target type text, trait text or none | methods | `ItemImpl` |
| function | name, params (name, type text), return type text, `async`/`unsafe` | none | `ItemFn` in a module |
| method | same as function, plus `self` form (none, `self`, `&self`, `&mut self`) | none | `ImplItemFn` in an `ItemImpl` |

Rules a reviewer can check:

- An impl node sits inside the module that contains the `impl` block, not inside the struct.
- A trait's methods are not nodes. Methods of `impl Trait for T` are nodes of that impl.
- A nested function inside a function body is not a node. A `mod` inside a function body is not a node. Each function and method keeps `data.nestedItems`, the count of fns, structs, enums, traits and impls written in its body (absent when 0), so the info panel can say "12 items inside the body are not shown".
- A module keeps `data.macroRules`, the count of `macro_rules!` it defines (absent when 0), for the text of an empty level.
- `cfg_*! { fn a() {} }` inside an `impl` or `trait` body is read like the module-level idiom: its tokens are re-parsed as members. One that is not a plain member list is a problem with file and line.
- `const`, `static` and type aliases are not nodes in version one. They are facts on their module: `consts` lists `{ name, form (const, static, type), type text, line }`. Promote them to nodes later if wanted (section 9).
- Items made by macros (`macro_rules!` output, derives) are not nodes.

## 2. Facts on every node

| Fact | Definition |
| --- | --- |
| file | Path of the `.rs` file, relative to the crate root folder. |
| lines | First and last line of the item, 1-based, from the span. Attributes and doc comments are inside the range. |
| visibility | One of `pub`, `pub(crate)`, `pub(super)`, `pub(in path)`, `private`. Methods in a trait impl take `pub` (the trait decides). |
| id | See below. |
| attrs | Attribute paths as text, e.g. `test`, `cfg(test)`, `derive(Debug)`, `deprecated`. |
| isTest | True when the item has `#[test]` or `#[cfg(test)]`, or any parent has `#[cfg(test)]`. |
| doc | First line of the `///` doc comment, or none. |

**Id.** Built from the path, never from lines. Segments join with `::`.

| Node | Id | Example |
| --- | --- | --- |
| crate | crate name | `flow_core` |
| module, struct, enum, trait, function | parent id + `::` + name | `flow_core::graph::Graph` |
| impl | parent module id + `::` + `<Type>` or `<Type as Trait>` | `flow_core::graph::<Graph as Display>` |
| method | impl id + `::` + name | `flow_core::graph::<Graph>::add_node` |

- The id uses the module path, not the file. Moving a module's code to another file keeps its ids. Adding, moving or deleting lines elsewhere keeps them too.
- Renaming an item or moving it to another module changes its id. That is a delete plus an add.
- Two siblings with the same id (two `impl Foo` blocks, `#[cfg]` variants) get `#2`, `#3`, in file order.
- Type text in an impl id is the source text with spaces removed, generics kept (`<Vec<T>>`).

## 3. Links

A link has a from-node, a to-node, a kind, and the file and line of the use. "Proven" means the parser can decide it from syntax alone.

| Link | Rust source | Proven? |
| --- | --- | --- |
| imports | `use a::b::C;` in module M gives M to the item named by the path. | Yes, when the path starts with `crate`, `self`, `super`, or names a module in this crate. Glob (`use a::*`) is approximate. External crates link to a leaf "external" node. |
| uses type | A type path in a field, param, return type or `let` annotation. | Yes, when the name resolves through the module's `use` lines or its own items. No, for type aliases to other aliases and for `Self`-dependent names (approximate). |
| implements | `impl Trait for Type`: impl to trait, impl to type. | Yes, when both names resolve. Blanket impls (`impl<T> Trait for T`) link to the trait only. |
| calls | A call `f(..)` or `a::f(..)` inside a function or method body. | Proven when exactly one method or function can be meant (known receiver type, path call). Several same-named impls (`From<u8>`, `From<u16>`): approximate, and impl methods of one trait link the trait. A generic, `impl Trait` or `dyn Trait` receiver, and `Trait::m(x)`: the trait node, approximate, never one impl. Unknown receiver: approximate to the method name's owners, none when three or more types or traits have it (the function then keeps `data.unresolvedCalls`, the count). A call chained on an outside type (`Builder::new().width(1)`) is dropped, except after a std accessor such as `get` or `unwrap`, and except in test and example targets. |
| returns error | A return type `Result<_, E>`. Link method or function to the type `E`. | Yes, when `E` resolves. Aliases such as `io::Result` link to the external node. |
| throws | `panic!`, `.unwrap()`, `.expect(..)`, `?` on an unresolved error. | Not linked. Stored as a fact `mayPanic: true` on the node. |

Each link carries `certainty`: `proven` or `approximate`. The chart draws approximate links dashed.

## 4. Hiding rules

These are chart settings, applied to the fact list before printing. None changes the facts.

| Rule | Meaning |
| --- | --- |
| kinds | Show only the checked kinds. A hidden node's links go to its nearest shown parent. |
| depth N | Show nodes up to N levels below the opened node. Deeper nodes fold into their parent. |
| hide private | Drop nodes whose visibility is `private`, unless a shown link points at them. An impl takes its trait's visibility, else its target type's; a public method takes its impl's. The opened module and its ancestors stay. Per container, the count of children this rule hid is `hiddenCounts` (`applyHidingWithInfo`). |
| hide tests | Drop nodes with `isTest` true. Default: on. |
| collapse | Fold one node's children into it. Links to children move to the node. Saved per id. |
| neighbours N | Show one node and everything within N links of it (N = 1, 2, 3). Both directions. |
| certainty | Hide `approximate` links. Default: show. |

Links that fold onto the same pair of nodes merge into one link with a count.

## 5. What the parser does not do

- No macro expansion. A macro call is read as text; items it makes do not exist.
- No type inference. `x.foo()` has no known receiver type.
- No trait resolution or dispatch. No `dyn` or generic target is chosen.
- No cross-crate reading. Other crates, `std` and dependencies are one "external" node each.
- No `cfg` evaluation, no build scripts, no `include!`. A `mod foo;` whose file is missing gives a problem note, not a crash.
- A file that fails to parse gives a problem note; its module has no children.

## 6. From today's model

| Today (`dsl/src/domain`) | Becomes | Change |
| --- | --- | --- |
| `Workspace`, `Diagram` (one level) | Fact list with a tree; one chart level per container node | Kept in idea. Rewritten around ids from section 2. |
| Resource kind `component` | module, struct, enum, trait, impl, function, method | **Dropped.** Replaced by concrete kinds. `ComponentDefinition` goes. |
| Resource kinds `database`, `repository`, `artifact`, `user`, `input-object`, `text`, `configuration`, `directory`, `library` | none | **Dropped.** `library` returns only as the "external" node. `directory` becomes module. |
| `Placement` (many per Resource) | none | **Dropped.** One node per item. |
| `Link` (with source and target port) | Link with kind and certainty | Kept, renamed fields. Ports removed. |
| `Port` (input, output, environment, local, configuration, exception, log) | function and method params; return type | **Dropped** as nodes. Params stay as facts on the node. |
| `ExceptionType` | the error type `E` in a returns-error link | **Dropped** as its own list; it is an ordinary struct or enum. |
| `DataType`, `TypeExpression`, `Catalog` (Types panel) | struct, enum; type text on facts | Kept as the Types panel, fed from struct and enum nodes. |
| `TestBlock`, `UnitTest`, `E2eInfo` | nodes with `isTest` | Dropped. Tests are ordinary function nodes, hidden by "hide tests". |
| `Annotation`, `Shape`, `SideChannel`, `LogChannel`, `EnvironmentVariable`, `LocalVariable`, `ConfigEntry` | none | **Dropped.** |
| `History`, `EditLock`, `Notifier`, `Viewport`, `ViewState`, `Navigator` | same | Kept. `Navigator` steps through container nodes. History covers only chart settings (read-only model). |
| `language/` Lexer, Parser, Binder, Compiler | Rust parser plus printer | Replaced. The DSL keeps a small grammar for the new kinds; it is output, not input. |
| Saved `flow-dsl.project`, `compatibility.test.ts` | none | **Dropped.** No old text must load. |
| `layout/` (ELK), `view/` chart | same | Kept. Node kinds need new looks. |

## 7. Decisions

| # | Question | Decision |
| --- | --- | --- |
| 1 | Methods: nodes or rows? | Nodes, inside their impl. |
| 2 | Method call, receiver unknown? | Link to all same-named methods, dashed (approximate). |
| 3 | Is DSL text hand-edited? | Yes, for now. The Monaco editor stays. |
| 4 | One crate or a workspace? | One crate at a time. Workspaces are a future goal (section 9). |
| 5 | const, static, type alias: nodes? | No. Facts on their module in version one (less clutter). Promote later if wanted. |

## 8. Languages

More parsers (Python, C) must fit later. One parser per language, each in its own folder (`parsers/rust/`, `parsers/python/`, `parsers/c/`). All emit the same language-neutral fact list.

| Language | Root | Kinds (from its profile table) |
| --- | --- | --- |
| Rust (now) | package (Rust label: crate) | module, struct, enum, trait, impl, function, method |
| Python (sketch) | package | module, class, function, method |
| C (sketch) | package (a folder or build target) | file, struct, enum, function |

- The root node's kind is `package` in every language. Rust shows it as "crate" through its profile label. Section 1's `crate` row is the Rust name for it.
- The root node carries a `language` fact (`rust`, `python`, `c`).
- Each profile table lists the kinds of its language: label, what it may contain, and the source syntax. Kind names are data, not code.
- The chart, ids, links, hiding rules and printer read the profile. They contain no language names.
- Ids keep the `::` join in every language; the profile may set another separator for display.
- Each parser declares which link kinds it can prove (section 3 is the Rust answer). A kind it cannot prove is not emitted.
- A link kind a language lacks is simply absent; hiding rules ignore kinds with no nodes.
- A package holds one language. Mixed-language projects are a future goal.

## 9. Limitations and future goals

| Item | Why it is limited | Future goal |
| --- | --- | --- |
| Approximate method calls (sample of 15 per crate, 8 crates: 11 of 120 wrong before R5, 10 after; a wrong one is mostly an outside trait method read as a crate trait, or a generic `M: SerializeMap` read as another trait) | `x.method()` has no known receiver type (a macro argument, a shadowed name, a chain through std) | Type inference, or an optional `rust-analyzer` pass; reading receivers inside macro arguments (collect.ts) |
| No macro expansion | The parser reads text, not expanded code. One idiom is read: a module-level call whose tokens are only items (cfg_fs! { pub mod fs; }, #![feature = "x"] kept as an attr) is re-parsed as items, and each node carries the attr `macro:name`. A macro_rules! body is never read. A fn written by a macro_rules! of this crate that has no pub in its tokens (hyper fi_fn!) takes the visibility and unsafe the macro writes (extern is not kept). A call that holds items but is not a plain item list (itflags!, hyper fi_fn!, tokio mock!) is not read and is a problem; the first problem reads skipped: N files and M macro calls not read | Optional expansion step |
| Macro-generated items (counts measured on real crates) | Only calls whose body is a plain item list are read. A call that generates items from a pattern (hyper `ffi_fn!`, serde `box_forwarded_impl!` and `deref_impl!`, tokio `generate_addr_of_methods!` and `mock!`) is a problem (`macro x! holds items but is not a list of Rust items; not read`), also inside impl and trait bodies. Calls not read, first problem: anyhow 0, semver 0, serde_json 7, serde 23, rand 0, clap_builder 0, hyper 20, tokio 26, ripgrep 1. Facts that are not nodes: `macro_rules!` definitions per crate (the `macroRules` counts): anyhow 15, serde_json 36, serde 47, rand 26, clap_builder 14, hyper 23, tokio 123, ripgrep 13 | Optional expansion step |
| Items inside fn bodies | Counted in `nestedItems`, not nodes. Per crate: anyhow 19, semver 15, serde_json 115, serde 103, rand 31, clap_builder 5, hyper 40, tokio 376, ripgrep 1 | Promote to nodes if wanted |
| Both cfg branches are nodes | cfg_a! { fn f() {} } cfg_b! { fn f() {} } give  and #2; a mod x; named twice in one parent is read once | Evaluate chosen cfg flags |
| No type inference | Needs a compiler front end | Same as above |
| No trait dispatch | Target depends on types | Link to all impls of the trait, dashed |
| No cross-crate or `std` reading | One crate at a time; external nodes only | Read dependency sources on demand |
| No `cfg` evaluation, build scripts or `include!` | Needs a build | Evaluate chosen `cfg` flags |
| Broken items are dropped | tree-sitter recovers; the reader drops only the broken item and notes a problem (macro bodies are skipped) | Keep partial items |
| Cargo workspaces | One crate at a time. A folder with [workspace] and no [package] gives one problem listing the member folders; members are not parsed. A folder with no Cargo.toml that holds crate folders (ripgrep `crates/`) gives the problem `not a crate: contains N crates` with `problem.members` set. [lib] path, [[bin]] path and edition.workspace are read (the edition only when [workspace.package] is in the same file). Only one root per package: other binaries are listed as files not read | Many crates in one chart |
| tests/, benches/, examples/ | Direct files become test modules under crate::tests#target, enches#target, examples#target, so ids never meet a real mod tests; - in a file name is _ in the id. Subfolder targets are not read | Read them as separate roots |
| const, static, type alias are facts only | Less clutter in version one. Associated consts and types of a trait or impl are facts on it (form `assoc const`, `assoc type`); fns and statics of extern blocks are oreign facts (statics join the consts) of the module | Promote to nodes |
| Other languages (Python, C) | Not built; design allows them (section 8) | One parser each |
| DSL still hand-editable | Kept for now | Decide later: output only, or editable |
| Old saves dropped | The model change replaces them. The rule is already dropped for `dsl/` | Done: `AGENTS.md` and `structure.md` updated. `compatibility.test.ts` samples may be removed with the model change |

## 10. Status

Built on main: facts (`src/facts/`), Rust reader with golden fixtures (`src/parsers/rust/`, `fixtures/rust/`), printer, hiding, code DSL compiler, level layout, chart with info and hiding panels, and the Code mode shell with a folder picker. Not built: removal of the old `domain/` and `language/`, Cargo workspaces, hand-editing of code DSL in Monaco.

**Decision (2026-12-30).** The old DSL app is kept for now. The Flow starter (its own unit tests, e2e views, Types panel) has no replacement until a TypeScript parser exists. Section 6 lists what is dropped when the old app goes, not today.

Differences from the plan above:

- Hiding hides approximate links by default (section 4 says show).
- A crate folder is read in the browser. Only the source files are saved (IndexedDB), not the facts.

Limits found while building (more in section 9):

| Limit | Detail | Future goal |
| --- | --- | --- |
| Link labels touch lines | A label can sit on a link line in dense levels | Route labels around lines |
| Wide charts need pan | A level with many nodes is wider than the screen; zoom stays readable | Fit modes, collapse by default |
| Workspaces | A Cargo workspace is not one chart | Many crates in one chart |
| Big levels | ELK took 2 s for 100 nodes with 200 links and 12.7 s for 200 nodes with 400 links, and overflows the stack on thousands. A level over 150 nodes or 300 merged links is cut to its most linked nodes (1000 nodes when it has no links, drawn as a grid); a layout error or 20 s timeout shows a message (levelLimits.ts) | Layout in slices, or ELK on a compound parent per module |
| Link crossings | Layout lowers them (`linkCrossings.ts`), not to zero | Better ordering |
| Macro bodies skipped | Items made by macros do not exist, except the item-list wrapper idiom above | Optional expansion |
| TypeScript reader missing | The Flow starter needs one before the old app can go | One parser per language (section 8) |
