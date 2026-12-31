# Rust toolchain on this machine

Installed 2026-12-30 to try cargo metadata, rustdoc JSON and rust-analyzer SCIP as fact sources for Code mode. The app does not need it: Code mode parses with tree-sitter in the browser.

## What is installed

| Part | Version | Why |
| --- | --- | --- |
| rustup | 1.29.4 | Installs and switches toolchains |
| stable-x86_64-pc-windows-gnu (default) | rustc / cargo 1.101.0 | `cargo metadata`, `cargo check` |
| rust-analyzer, rust-src (stable) | 1.101.0 | `rust-analyzer scip` |
| nightly-x86_64-pc-windows-gnu | rustc 1.103.0-nightly (86e1353db 2026-12-29), cargo 1.103.0-nightly | rustdoc JSON needs `-Z` |
| rust-docs-json (nightly) | same | std docs as JSON |

Profile is `minimal`. Default host is `x86_64-pc-windows-gnu`.

| Where | Path | Size |
| --- | --- | --- |
| RUSTUP_HOME | `C:\Users\Tyler\.rustup` | 1.9 GB |
| CARGO_HOME | `C:\Users\Tyler\.cargo` (bin, registry) | 0.4 GB |
| PATH | rustup-init added `C:\Users\Tyler\.cargo\bin` to the user PATH | |
| Scratch tests | `C:\Users\Tyler\.kiro\crew\scratch\rust-tc` | 0.4 GB, can be deleted |

## Why GNU, not MSVC

| Host | Result |
| --- | --- |
| msvc | Fails. VS 2019 Build Tools and VS 2022 have `link.exe`, but no Windows SDK: `LNK1181: cannot open input file 'kernel32.lib'`. Toolchains removed. |
| gnu + MSYS2 gcc 11.2 (binutils 2.37, `C:\msys64\mingw64`) | Links, but every build script crashes: `0xc0000005 STATUS_ACCESS_VIOLATION`. |
| gnu + Rust's bundled `ld` | Works. Set in `C:\Users\Tyler\.cargo\config.toml`. |

`C:\Users\Tyler\.cargo\config.toml`:

```toml
[target.x86_64-pc-windows-gnu]
rustflags = ["-C", "link-arg=-BC:/Users/Tyler/.rustup/toolchains/stable-x86_64-pc-windows-gnu/lib/rustlib/x86_64-pc-windows-gnu/bin/self-contained"]
```

To use MSVC instead, install the Windows 10/11 SDK in the Visual Studio Installer (needs admin), then `rustup toolchain install stable-x86_64-pc-windows-msvc`.

## Commands (anyhow 1.0.86, semver 1.0.23)

Run on copies in the scratch folder with `CARGO_TARGET_DIR` set there. Never build inside `dsl/real-crates`.

| Command | Needs linker | Exit | Time | Output |
| --- | --- | --- | --- | --- |
| `cargo metadata --no-deps --format-version 1` | no | 0 / 0 | 0.06 s / 0.03 s | 12 KB / 6 KB JSON on stdout |
| `cargo +nightly rustdoc --lib -- -Z unstable-options --output-format json` | yes, for build scripts | 0 / 0 | 0.8 s / 0.6 s | `target/doc/anyhow.json` 224 KB (127 items), `semver.json` 320 KB (313 items) |
| `rust-analyzer scip . --output <file>.scip` | yes, it runs build scripts | 0 / 0 | 16.6 s / 3.8 s | 630 KB / 470 KB protobuf |

rustdoc JSON `format_version` is 62. It changes between nightlies, so a reader must check it. rust-analyzer also logs `ERROR Bug: definition at ... should have been in an SCIP document` for some test files; the exit code is still 0.

Sample entries:

| Source | anyhow | semver |
| --- | --- | --- |
| metadata | `targets`: lib, 14 test, custom-build; 6 deps | lib, 4 test, bench, custom-build; 1 dep |
| rustdoc JSON `index` | `37` Context (trait), `49` downcast_mut (function), `136` new (function) | `75` Version (struct), `74` BuildMetadata (struct), `326` is_empty (function) |
| SCIP symbols | `rust-analyzer cargo anyhow 1.0.86 lib/Error#`, `.../test/test_downcast/drop/DetectDrop#`, `.../drop/Flag#` | `rust-analyzer cargo semver 1.0.23 lib/Version#`, `lib/VersionReq#`, `lib/Prerelease#` |

## The 9 real crates

`cargo check --lib` (`--bins` for ripgrep), default features, each in its own target folder. All 9 pass with the config above. None compiles a proc-macro with default features. "Build script" means one of the crates built has a `build.rs`, so a linker is needed.

| Crate | Build script | Check | Time |
| --- | --- | --- | --- |
| anyhow-1.0.86 | yes | ok | 0.7 s |
| clap_builder-4.5.2 | no | ok | 2.5 s |
| hyper-1.3.1 | no | ok | 1.2 s |
| rand-0.8.5 | no | ok | 1.1 s |
| ripgrep-14.1.0 | yes (no lib, binary only) | ok | 6.9 s |
| semver-1.0.23 | yes | ok | 0.8 s |
| serde-1.0.203 | yes | ok | 2.8 s |
| serde_json-1.0.120 | yes (serde) | ok | 5.6 s |
| tokio-1.38.0 | no | ok | 0.4 s |

Without a linker, only clap_builder, hyper, rand and tokio would check. `cargo metadata` works for all 9 without one.

## Reinstall or remove

| Do | Command |
| --- | --- |
| Install | `rustup-init.exe -y --default-toolchain stable --default-host x86_64-pc-windows-gnu --profile minimal` (from https://win.rustup.rs/x86_64) |
| Add parts | `rustup component add rust-analyzer rust-src` and `rustup toolchain install nightly --profile minimal -c rust-docs-json` |
| Pin nightly | `rustup toolchain install nightly-2026-12-30 --profile minimal -c rust-docs-json` (date of the build above plus one day; not tried) |
| Linker fix | Write the `config.toml` above |
| Update | `rustup update` |
| Remove all | `rustup self uninstall` (deletes both homes and the PATH entry) |
