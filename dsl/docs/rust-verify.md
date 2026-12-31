# Rust parser check against the compiler tools

`npm run verify:rust` compares our reader (`parseCrate`) with two tools that compile the code: rustdoc JSON (items) and a rust-analyzer SCIP index (calls). The tools are the ground truth; nothing here tunes the parser. Setup of the tools: `docs/rust-toolchain.md`.

## Run

| Command | Does |
| --- | --- |
| `npm run verify:rust -- <crate folder>` | One crate. Add `--bin NAME` for a binary, `--sub PATH` for a crate inside a repo, `--features a,b` to make features default. Prints the report. |
| `npm run verify:rust -- --all <real-crates folder>` | The 9 real crates plus ripgrep's `ignore` and `searcher`, and hyper and tokio again with `full`. Prints the summary tables. |

Work files (crate copy, `target/`, rustdoc JSON, `index.scip`, `result.json`, `report.md`) go to `$VERIFY_RUST_WORK`, else `<tmp>/flow-verify-rust/<name>`. `report.md` holds the first 15 mismatches per kind, side and reason, with file and line. Delete `index.scip` to redo the index. A full run needs a few minutes (tokio and ripgrep dominate). Code: `scripts/verify-rust/` (`gen.mjs` tools, `items.ts` `links.ts` `scip.ts` `rustdoc.ts` `report.ts` logic, `cli.ts` glue). Tests: `src/parsers/rust/verifyRust.test.ts` (pure functions only).

## How it compares

- **Items.** rustdoc JSON (`--document-private-items --document-hidden-items`, nightly, format 62) is flattened to module, struct, enum, trait, function, method, impl and const (module consts, type aliases, associated consts and types). Pairing: kind plus canonical path (`crate::mod::Name`); impls, methods and associated consts pair by file, name and last line (our lines start at the doc comment, rustdoc's at the keyword). Visibility is compared on the pairs.
- **Reasons** for an item on one side only: `cfg/feature` (an attribute or an enclosing `cfg_*!` macro on our side), `macro-expanded` (rustdoc span is a macro call, a derive, or text without the plain declaration), `test code` (`isTest`), `inside fn body` (by design: nested items are not nodes), `rustdoc omits` (impls on `dyn` types), else `real parser defect`. A child of a missing parent takes the parent's reason.
- **Calls.** `rust-analyzer scip` is decoded with a small protobuf reader (no dependency). Every reference to a function or method symbol becomes (caller = our innermost fn node at that file and line, target = our node holding the definition). Our `calls` link is `correct` when SCIP has the same target on the same file and line, `wrong` when it has other targets there, and `unverifiable` when it has no function reference on that line. A wrong link is split by what SCIP says: another node, a trait method or nested fn (we have no node), or a function outside the crate. Recall counts caller to target pairs.

## Results

Default features, host `x86_64-pc-windows-gnu`, rustdoc 1.103 nightly (2026-12-29), rust-analyzer 1.101. "Rustdoc items we have" is both over (both + rustdoc-only). Numbers in brackets are `real parser defect`.

### Items per crate

| crate | rustdoc items | both | rustdoc-only | ours-only | rustdoc items we have | visibility agrees |
| --- | --- | --- | --- | --- | --- | --- |
| anyhow | 238 | 233 | 5 (1) | 228 (1) | 97.9% | 100.0% |
| semver | 229 | 152 | 77 (0) | 105 (0) | 66.4% | 100.0% |
| serde_json | 1399 | 979 | 420 (0) | 1057 (0) | 70.0% | 100.0% |
| serde | 4079 | 1281 | 2798 (0) | 35 (0) | 31.4% | 100.0% |
| rand | 924 | 310 | 614 (0) | 163 (0) | 33.5% | 100.0% |
| clap_builder | 2371 | 1814 | 557 (0) | 190 (0) | 76.5% | 100.0% |
| hyper | 240 | 201 | 39 (0) | 1297 (0) | 83.8% | 100.0% |
| tokio | 434 | 367 | 67 (0) | 7625 (0) | 84.6% | 99.4% |
| ripgrep (bin `rg`) | 1724 | 1264 | 460 (0) | 278 (0) | 73.3% | 100.0% |
| ripgrep `ignore` | 443 | 324 | 119 (0) | 120 (0) | 73.1% | 100.0% |
| ripgrep `searcher` | 377 | 249 | 128 (0) | 151 (0) | 66.0% | 100.0% |
| hyper, `full` | 1418 | 1146 | 272 (0) | 352 (1) | 80.8% | 100.0% |
| tokio, `full` | 5705 | 4396 | 1309 (0) | 3596 (41) | 77.1% | 100.0% |

Why "we have" is low for serde (31%) and rand (34%): the rustdoc-only items are derive output and macro-written impls (`impl_uint!`, `forward_to_deserialize_any!`), which the reader skips by design. Why ours-only is large for hyper and tokio: with default features almost nothing compiles, while we read every `cfg` branch. The `full` rows are the fair comparison.

### Items per kind, totals of the 11 default-feature rows

Columns of reasons: cfg/feature, macro-expanded, test code, inside fn body, rustdoc omits, real parser defect.

| kind | both | rustdoc-only | ours-only | visibility agrees |
| --- | --- | --- | --- | --- |
| module | 267 | 0 / 0 / 0 / 0 / 0 / 1 | 418 / 0 / 434 / 0 / 0 / 1 | 99.3% |
| struct | 479 | 0 / 15 / 0 / 0 / 0 / 0 | 564 / 1 / 124 / 0 / 0 / 0 | 100.0% |
| enum | 101 | 0 / 1 / 0 / 0 / 0 / 0 | 91 / 0 / 18 / 0 / 0 / 0 | 100.0% |
| trait | 106 | 0 / 2 / 0 / 0 / 0 / 0 | 54 / 0 / 21 / 0 / 0 / 0 | 100.0% |
| function | 282 | 0 / 0 / 0 / 0 / 0 / 0 | 569 / 0 / 2397 / 0 / 0 / 0 | 100.0% |
| method | 3961 | 0 / 3200 / 0 / 100 / 0 / 0 | 3748 / 0 / 372 / 0 / 6 / 0 | 100.0% |
| impl | 1395 | 0 / 1693 / 0 / 26 / 0 / 0 | 1430 / 0 / 186 / 0 / 4 / 0 | 100.0% |
| const | 583 | 0 / 226 / 0 / 20 / 0 / 0 | 624 / 1 / 186 / 0 / 0 / 0 | not compared |

Visibility is compared on 6,591 pairs and disagrees on 2 (tokio, `private` in the root against our `pub`; see defect 6). It is skipped for consts (a const fact has no visibility of its own) and for trait impl items (inherited). rustdoc cannot tell root `pub(crate)` from private, or `pub(super)` one level down from `pub(crate)`; those pairs count as agreeing.

### Calls per crate

Wrong = wrong node + trait method + outside crate. Precision = correct / (correct + wrong), so unverifiable links are left out. "Without trait method" leaves out links to a trait where SCIP names the trait's method (a coarser link by design).

| crate | our calls | correct | wrong node | trait method | outside crate | unverifiable | precision | proven | approx. | without trait method | SCIP pairs | recall | recall proven | recall in src |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| anyhow | 209 | 141 | 26 | 2 | 10 | 30 | 78.8% | 83.4% | 53.6% | 79.7% | 261 | 54.0% | 48.3% | 63.0% |
| semver | 135 | 120 | 12 | 0 | 3 | 0 | 88.9% | 90.9% | 0.0% | 88.9% | 176 | 68.2% | 68.2% | 95.2% |
| serde_json | 1171 | 702 | 148 | 73 | 17 | 231 | 74.7% | 83.2% | 46.6% | 81.0% | 979 | 70.9% | 61.3% | 79.3% |
| serde | 500 | 251 | 14 | 217 | 1 | 17 | 52.0% | 100.0% | 2.5% | 94.4% | 298 | 84.2% | 82.2% | 84.2% |
| rand | 199 | 145 | 2 | 26 | 0 | 26 | 83.8% | 98.6% | 7.1% | 98.6% | 175 | 82.9% | 81.7% | 82.9% |
| clap_builder | 2363 | 1985 | 219 | 14 | 24 | 121 | 88.5% | 98.6% | 63.0% | 89.1% | 2239 | 89.4% | 71.2% | 89.4% |
| hyper | 1012 | 31 | 0 | 2 | 1 | 978 | 91.2% | 96.6% | 60.0% | 96.9% | 42 | 73.8% | 66.7% | 73.8% |
| tokio | 6081 | 93 | 29 | 5 | 51 | 5903 | 52.2% | 59.1% | 32.6% | 53.8% | 152 | 61.2% | 51.3% | 61.2% |
| ripgrep (bin `rg`) | 563 | 474 | 33 | 41 | 11 | 4 | 84.8% | 93.0% | 52.2% | 91.5% | 502 | 93.8% | 82.7% | 94.0% |
| ripgrep `ignore` | 647 | 572 | 53 | 0 | 5 | 17 | 90.8% | 96.5% | 66.9% | 90.8% | 673 | 85.0% | 73.0% | 87.1% |
| ripgrep `searcher` | 644 | 617 | 3 | 23 | 1 | 0 | 95.8% | 100.0% | 53.4% | 99.4% | 702 | 87.9% | 83.5% | 88.1% |
| hyper, `full` | 1012 | 787 | 34 | 20 | 48 | 123 | 88.5% | 99.2% | 57.6% | 90.6% | 885 | 88.9% | 74.0% | 88.9% |
| tokio, `full` | 6081 | 3294 | 496 | 29 | 225 | 2037 | 81.5% | 91.8% | 57.2% | 82.0% | 6951 | 47.7% | 37.6% | 76.4% |

"Recall in src" counts only callers in the crate's own `src/`; the rest are callers in `tests/`, which our reader does not link to the library (anyhow: 54.0% overall, 63.0% in src). Hyper and tokio with default features are mostly unverifiable (SCIP skips the `cfg`-off code), so read the `full` rows.

## Real parser defects, ranked

Ranked by how many links or items they touch. Evidence is in `report.md` of each crate.

| # | Defect | Evidence | Fix area |
| --- | --- | --- | --- |
| 1 | An approximate call is linked to a local method by name, though the receiver is a type from outside the crate. Approximate precision is 47% to 67% on the big crates (tokio `full` 57%, serde_json 47%, clap 63%, ripgrep 52%). | `ignore` `gitignore.rs:107` `Gitignore::new` links `Ignore::parent`; SCIP says `Path::parent`. anyhow `fmt.rs:49` links `Backtrace::status`; SCIP says an outside `status`. ripgrep `search.rs:427` links `SearchResult::stats`; SCIP says outside. | `resolveReceiver.ts`, `resolveLinks.ts`: unknown-receiver rule |
| 2 | Inner file attribute `#![cfg(...)]` is not recorded, so the module and everything in it looks always compiled. 4 source files in the 9 crates start with one, all in tokio (signal/unix.rs, signal/windows.rs, s/mod.rs, 
et/mod.rs). | tokio `full`: 41 ours-only items, all `src/signal/unix.rs` (`#![cfg(unix)]`) and the same shape elsewhere: 1 module, 4 structs, 5 functions, 22 methods, 8 impls. Rustdoc builds for Windows and has none of them. | `collect.ts`: read `inner_attribute_item` into the module's `attrs` |
| 3 | The same source file is read twice when a test target includes it with `#[path]`; links then land in the copy (`tests#target::...`). | serde_json `tests/lexical/mod.rs` includes `src/lexical/*`: ids `serde_json::tests#target::lexical::lexical::float::from_float` beside `serde_json::lexical::float::...`. Wrong approximate links point at both copies (`float.rs:148`). | `parseCrate.ts`: test targets and `#[path]` |
| 4 | Several definitions of one name under different `cfg`s get `#2`, `#3`; a link goes to the first whatever the target. | `ignore` `walk.rs:1877`: proven link to `device_num`, SCIP resolves `device_num#2` (the Windows one). `walk.rs:1612`: links `from_path#2` and `#3`, SCIP says `from_path`. | `resolveLinks.ts`: choose by `cfg` or link all |
| 5 | Calls from `tests/` into the library are not linked, and some calls inside `src` are missed (recall in src 63% to 95%); the cause of those was not traced. | anyhow `tests/test_downcast.rs:17` to `Error::downcast` (recall in src 63% against 54% overall). ripgrep `main.rs:44` `main` to `flags::parse::parse`; `main.rs:87` `run` to `search#2`. clap `color.rs:72` `ColorChoice::possible_values` to `<ColorChoice as ValueEnum>::to_possible_value`. rand `seq/mod.rs:540` `choose_weighted` to `WeightedIndex::new`. | `resolveCalls`, `resolveReceiver.ts` |
| 6 | Visibility of an item inside a nested `pub(in ...)` or `pub(super)` chain differs from rustdoc in a handful of places. | tokio `task/local.rs:638` `spawn_named`: rustdoc `pub(super)`, ours `pub(in path)`. tokio default: 2 modules `pub` in ours, private in the root for rustdoc. | `collect.ts` visibility |

Not defects, counted in the tables: 217 of serde's 500 links go to a trait (`SerializeMap`) where SCIP names the trait's method; the model has no trait-method node, so this is the coarse link by design. Derive and macro output (about 4,900 rustdoc-only methods and impls over the 11 rows) and items inside function bodies are by design in `code-model.md`.

## What cannot be compared

- **Features and platform.** rustdoc and rust-analyzer see one build: default features (or `full`), Windows. We read every `cfg` branch, so `cfg/feature` ours-only counts are large and say nothing about the parser. `#[cfg(unix)]` code is absent from both tools on this host.
- **Trait method signatures** (listed in `signatures`, not nodes) and struct fields, variants and `extern` fns are not compared.
- **Consts** carry no visibility of their own; rustdoc has it. Not compared.
- **Other link kinds** (`imports`, `uses type`, `implements`, `returns error`) have no ground truth here. Only `calls` is checked.
- **SCIP references are not all calls.** A function passed as a value (`.map(foo)`) is a reference too; it counts in recall.
- **Unverifiable links.** A link on a line where SCIP has no function reference (macro bodies, `cfg`-off code) is neither right nor wrong. A call split over lines puts our line and SCIP's line apart; the pair-level numbers in `result.json` (`pairs`) ignore lines.
- **`macro-expanded` is a rule, not a proof.** An item counts as macro-written when rustdoc's span is a macro call, a derive, or text without `fn name` or the matching keyword. I read the span text of the first 6 per category in rand, clap_builder and tokio (all were derives or macro calls such as `reader!(ReadU8, u8)`, `pin_project!`, `thread_local!`). Not all 15 per category were read by hand in every crate.
- **ripgrep's root is a binary** (`rg`), so its items are the binary's modules; `ignore` and `searcher` are the library crates and both check.
- **Impl module for rustdoc.** rustdoc lists impls outside modules and gives inline modules only their header lines. The impl's module is taken from its type when that is in the same file, else from the file. Visibility of a few methods can be off for that reason.
