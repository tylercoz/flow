# Real crates for Code mode

Real Rust crates to try the parser on. Pick one folder in **Open Rust folder**.

This folder is git-ignored (size, and the code belongs to its authors). `npm run fetch:crates` (from `dsl/`) rebuilds it from `crates.json`: exact versions, source URLs, licences. It skips folders that already exist.

| Folder to open | Files (.rs) | Lines | Licence | Style |
| --- | --- | --- | --- | --- |
| `semver-1.0.23` | 17 | 3k | MIT OR Apache-2.0 | small, plain; start here |
| `anyhow-1.0.86` | 36 | 6k | MIT OR Apache-2.0 | cfg-heavy |
| `rand-0.8.5` | 26 | 9k | MIT OR Apache-2.0 | trait-heavy |
| `serde-1.0.203` | 20 | 16k | MIT OR Apache-2.0 | macro-heavy |
| `hyper-1.3.1` | 59 | 20k | MIT | trait and cfg heavy |
| `serde_json-1.0.120` | 68 | 23k | MIT OR Apache-2.0 | trait-heavy, many modules |
| `clap_builder-4.5.2` | 56 | 28k | MIT OR Apache-2.0 | big builder API |
| `tokio-1.38.0` | 503 | 122k | MIT | stress test |
| `ripgrep-14.1.0` | 98 | 50k | MIT OR Unlicense | Cargo workspace |

`ripgrep-14.1.0` is a workspace root. Open `ripgrep-14.1.0/crates/ignore` (or another `crates/*` member) to read one crate. Opening the root reads only its own package.

Known limits: one crate at a time; Cargo workspaces are not followed (see `docs/code-model.md`). `ripgrep` omits the `HomebrewFormula` symlink, which Windows cannot create.

Licences stay with the authors. Nothing here is committed or redistributed by Flow.
