# Rust parser fixtures

Four tiny crates. Never built; only parsed. Ids follow `dsl/docs/code-model.md` section 2, links section 3. This is the answer key. `[a]` = approximate.

| Crate | Tests |
| --- | --- |
| `basic` | kinds, visibility, docs, file modules, consts |
| `links` | every link kind |
| `tests` | `isTest`, attrs |
| `edge` | `#2` ids, hidden nodes, problems |
| `paths` | `#[path]` on `mod`: file, inline, `..`, tests/ target |
| `targets` | tests/, benches/, examples/ ids (`tests#target`), - in a file name, a real `mod tests` |
| `wrappers` | items in `cfg_*! { }` macros, `#![feature]`, nested wrappers, skipped macros and files |
| `cargopaths` | `[lib] path`, `[[bin]]`, inherited edition, files not read |
| `workspace` | `[workspace]` with members, no package |
| `items` | assoc consts and types, `extern` fns, `dyn` ids, impls with one label |

## basic

Nodes: `basic`, `basic::foo`, `basic::foo::Foo`, `basic::foo::foo_fn` (`pub(crate)`), `basic::inline`, `basic::inline::helper`, `basic::Point`, `basic::Shape`, `basic::Draw`, `basic::<Point>`, `basic::<Point>::new`, `basic::<Point>::secret` (private), `basic::<Point as Draw>`, `basic::<Point as Draw>::draw` (`pub`), `basic::make`, `basic::private_fn`.

Facts on `basic`, not nodes: consts `MAX` (const), `NAME` (static), `Id` (type). `foo` is in `src/foo.rs`, `inline` has no file.

Links: `<Point as Draw>` implements `Draw` and `Point`; `make` calls `<Point>::new` (via `Point::new`).

## links

Nodes: `links`, `links::model`, `links::util`, `links::Store`, `links::<Store>` with `new`, `get`, `load`, `run`; `links::model::Item`, `links::model::AppError`, `links::model::<Item>::touch`; `links::util::double`, `helper`, `parse`.

| From | To | Kind |
| --- | --- | --- |
| `links` | `links::model::Item`, `links::model::AppError` | imports |
| `links` | `links::util` (glob) | imports [a] |
| `links` | external `std` | imports |
| `links::model` | `links::util::double` (`super::`) | imports |
| `links::model` | external `serde` | imports |
| `links::util` | `links::model::AppError` | imports |
| `links::Store` | `links::model::Item` | uses type |
| `<Store>::get` | `Item` | uses type |
| `<Store>::load` | `AppError` | returns error |
| `<Store>::load` | `util::parse` | calls |
| `<Store>::load` | `<Store>::get` | calls [a] (`self.get`) |
| `<Store>::run` | `util::double` | calls |
| `<Store>::run` | `<Store>::new` | calls [a] (`Self::new`) |
| `<Store>::run` | `<Item>::touch` | calls [a] (unknown receiver) |
| `<Store>::run` | `util::helper` | calls [a] (closure) |
| `<Item>::touch` | `util::double` | calls |
| `util::parse` | `AppError` | returns error |

`mayPanic`: `<Store>::load` (`?`, `unwrap`). `Item` derives `Clone`, `Serialize`.

## tests

Nodes: `tests`, `tests::Counter` (derive `Debug, Clone`), `tests::old` (`deprecated`), `tests::add`, `tests::stray_test` (isTest), `tests::tests` (`cfg(test)`, isTest), `tests::tests::Fixture`, `tests::tests::<Fixture>`, `tests::tests::<Fixture>::new`, `tests::tests::helper`, `tests::tests::adds` (`test`). Every node under `tests::tests` has isTest.

Links: `adds` calls `<Fixture>::new`, `helper`, `tests::add`; `tests::tests` imports `tests` (`super::*`, glob [a]).

## edge

Nodes: `edge`, `edge::broken` (child `ok` only, problem: the broken fn is dropped), `edge::missing` (no children, problem), `edge::Foo`, `edge::<Foo>`, `edge::<Foo>::a`, `edge::<Foo>#2`, `edge::<Foo>#2::b`, `edge::outer`.

Not nodes: `inner`, `hidden`, `hidden::x`, `say` (macro). `say!()` makes no link and no items.

Problems: `mod missing;` file not found; `broken.rs` fails to parse.

## macros

Nodes: `macros`, `macros::after_macro`. No problems.

## recover

Nodes: `recover`, `recover::good`, `recover::good::fine`, `recover::before`, `recover::after`. Problem: `broken` in `src/lib.rs`, dropped.

## targets

Nodes: `targets`, `targets::add`, then `targets::tests` (`it`, with `common` and `adds`), `targets::benches` (`speed`), `targets::examples` (`demo`). Everything except `targets` and `add` has isTest.
