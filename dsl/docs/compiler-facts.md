# Compiler facts (optional)

The app runs in the browser and has no compiler. A person who has Rust installed can run one command, get a small file of calls the compiler resolved, and load it in Code mode. Without the file nothing changes.

## Make the file

`npm run facts:rust -- <crate folder> [--out file] [--bin NAME] [--sub PATH] [--features a,b]`

It copies the crate, runs `rust-analyzer scip` on the copy (cargo output goes to `$VERIFY_RUST_WORK`, else the temp folder; delete it after), reads the crate with our parser and writes `<crate folder>.flowfacts.json` next to the folder. It prints precision and recall before and after the merge. Setup of the tools: `rust-toolchain.md`. Code: `scripts/compiler-facts/`, shared SCIP code in `scripts/verify-rust/`.

## File format 1

`format`, `tool` (rust-analyzer and rustc versions), `crate` (name, version), `ids` and `files` (string tables), `calls` (`[caller, target, file, line]`, indexes into the tables, our node ids), `opaque` (`[file, line]` of references SCIP resolved to a trait method or to something outside the crate). No rustdoc data: a merge never changes nodes, so visibility has no use yet.

## Load it

Code mode, button **Load compiler facts**. The file must be format 1, and its crate name (and version, when both sides have one) must match the open crate. The sidecar is kept in IndexedDB with the sources and comes back on reload. **Remove compiler facts** restores the parsed links. A new folder drops it.

`mergeCompilerFacts` (`src/compilerfacts/`) changes only `calls` links, on the same file and line:

| Case | Result |
| --- | --- |
| SCIP call we had no link for | added, `proven`, `source: 'scip'` |
| Approximate link SCIP confirms | upgraded to `proven` |
| Approximate link SCIP contradicts (other target, trait method, outside) | dropped |
| Proven link SCIP contradicts | kept (the reader said proven; see Limits) |
| Id not in the open crate | ignored, counted as unknown |

Merging twice equals merging once.

## Results

Default features, as in `rust-verify.md` (tokio with `full`). Precision = correct / (correct + wrong). Recall = SCIP caller-to-target pairs we link. Judged against the same SCIP index, so recall after is 100% by construction; the real gain is precision and the links added.

| crate | sidecar | precision before | after | recall before | links added / dropped |
| --- | --- | --- | --- | --- | --- |
| anyhow | 16 KB | 78.8% | 94.2% | 54.0% | 266 / 13 |
| semver | 13 KB | 88.9% | 96.8% | 68.2% | 238 / 3 |
| ripgrep `ignore` | 37 KB | 90.8% | 98.6% | 85.0% | 663 / 40 |
| ripgrep `rg` | 51 KB | 84.8% | 97.1% | 93.8% | 548 / 54 |
| tokio `full` | 423 KB | 81.5% | 97.4% | 47.7% | 5528 / 519 |

Sizes are far under 5 MB, so no per-line data is left out. The remaining wrong links are proven ones SCIP contradicts (anyhow 25, ignore 18, tokio 231): reader defects, listed in `rust-verify.md`.

## Limits

- One build: default features and the host platform. `cfg`-off code gets no compiler facts.
- Only `calls`. No rustdoc visibility.
- Real-crate sidecars are not committed: they sit next to the crates in `real-crates/` (git-ignored).
