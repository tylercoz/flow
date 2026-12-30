# Parser spike: tree-sitter Rust in WASM

**Verdict: use it.** `web-tree-sitter` 0.27.3 and `tree-sitter-rust` 0.24.0 work offline in node (vitest), in a Vite dev worker and in a production build. No backend, no config change to the main app.

Code: the spike folder `dsl/src/parsers/spike/` was removed when the real reader landed in `dsl/src/parsers/rust/` (`loadRustParser.ts`, `rust.worker.ts`). The spike was in `dsl/src/parsers/spike/` (`rustParser.ts` loader, `spike.worker.ts`, `rustParser.spike.ts` (node test, not named `.test.ts` because `starterTests.test.ts` requires every test file to be in `scripts/test-map.json`; rename it when the real parser lands), `check.mjs` browser check, own `vite.spike.config.ts`).

## Load recipe

1. `npm i web-tree-sitter tree-sitter-rust`. The grammar package ships `tree-sitter-rust.wasm`; nothing to commit.
2. In the worker, import both files as URLs: `import x from 'web-tree-sitter/web-tree-sitter.wasm?url'` and `'tree-sitter-rust/tree-sitter-rust.wasm?url'`. Vite hashes and copies them.
3. `await Parser.init({ locateFile: () => runtimeUrl })`, then `parser.setLanguage(await Language.load(grammarUrl))`.
4. Create the worker with `import W from './x.worker?worker'; new W()`. This works in dev (module worker) and build (iife, as `worker.format` already says). `new Worker(new URL(...))` without `?worker` fails in dev ("Cannot use import statement").
5. In node, pass `require.resolve(...)` paths as the two URLs.
6. Call `tree.delete()` after use. WASM memory is not garbage collected.

## Checks

| Where | Result |
| --- | --- |
| vitest (node) | 3 tests pass |
| Vite dev worker, port 5398 | parses; both wasm served `200 application/wasm` |
| `vite build` + `vite preview`, port 5398 | parses; both wasm served `200 application/wasm` from `/assets/<name>-<hash>.wasm` |

## Sizes

| File | Raw | Gzip |
| --- | --- | --- |
| `web-tree-sitter.wasm` (runtime) | 212,756 | 85,070 |
| `tree-sitter-rust.wasm` (grammar) | 1,102,547 | 119,110 |
| worker JS (runtime glue) | 85,140 | 20,816 |
| **Total, loaded lazily** | **1.40 MB** | **about 225 kB** |

- Main bundle change: none. The worker and wasm are separate lazy assets, nothing imports them yet.
- Install size: `tree-sitter-rust` is 14.4 MB in `node_modules` (native prebuilds and sources) and `web-tree-sitter` 4.5 MB. Only the wasm ships.

## Timings (Chromium worker, includes first call)

| Input | Parse time |
| --- | --- |
| `fixtures/rust/basic/src/lib.rs` (53 lines) | 3 ms |
| `fixtures/rust/edge/src/broken.rs` | 3 ms |
| Synthetic, 6000 lines (1000 struct + impl blocks) | 26 to 31 ms |

Runtime and grammar load takes a few hundred ms once per worker, not measured separately.

## Broken file

`edge/src/broken.rs` gives a partial tree, not a failure. `root.hasError` is true; both functions are kept:

```
(source_file
  (function_item name: (identifier) parameters: (parameters) body: (block))
  (function_item name: (identifier) parameters: (parameters (MISSING ")"))
    body: (block (ERROR) (empty_statement))))
```

Report `MISSING ) @3` and `ERROR @4` as diagnostics; keep the rest of the facts.

## Problems found

| Problem | Effect |
| --- | --- |
| Rolldown warns "direct eval" in the runtime glue | Warning only; build passes |
| `tree-sitter-rust` has an install script (`node-gyp-build`) that npm skips | Harmless; we use only the wasm |
| `?worker` required in dev | See recipe step 4 |
| `tree.delete()` needed | Leaks otherwise |
| Test and check scripts need the wasm as a file path in node | `require.resolve` |

## Adding a language

1. `npm i tree-sitter-python` (or `-c`). Check that the package contains a `.wasm`; if not, build one with `tree-sitter build --wasm`.
2. Import its wasm as `?url`, call `Language.load` with it. The runtime is shared, so only the grammar (about 0.3 to 1.5 MB) is added.
3. Write one extractor per language that fills the shared fact list. Load grammars on demand, one worker each or one worker with a language map.
