// `npm run verify:rust -- <crate folder> [--bin NAME] [--sub PATH]` or `-- --all <real-crates folder>`.
// Work files (crate copy, target, rustdoc JSON, SCIP index, result.json, report.md) go to $VERIFY_RUST_WORK
// or <tmp>/flow-verify-rust/<name>. Needs rustup with a nightly toolchain and rust-analyzer (docs/rust-toolchain.md).
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'

const dsl = resolve(import.meta.dirname, '../..')
const args = process.argv.slice(2)
const flag = (name) => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1] }
const root = process.env.VERIFY_RUST_WORK ?? join(tmpdir(), 'flow-verify-rust')
const node = (script, argv) => spawnSync(process.execPath, [script, ...argv], { cwd: dsl, stdio: 'inherit' })

// ripgrep's repository root is a binary; its library crates sit in crates/. The 9 real crates, as the doc lists them.
const ALL = [
  ['anyhow-1.0.86'], ['semver-1.0.23'], ['serde_json-1.0.120'], ['serde-1.0.203'], ['rand-0.8.5'],
  ['clap_builder-4.5.2'], ['hyper-1.3.1'], ['tokio-1.38.0'],
  ['ripgrep-14.1.0', '--bin', 'rg', 'ripgrep'],
  ['ripgrep-14.1.0', '--sub', 'crates/ignore', 'rg-ignore'],
  ['ripgrep-14.1.0', '--sub', 'crates/searcher', 'rg-searcher'],
  ['hyper-1.3.1', '--features', 'full', 'hyper-full'],
  ['tokio-1.38.0', '--features', 'full', 'tokio-full'],
]

if (node('scripts/verify-rust/build-cli.mjs', []).status !== 0) process.exit(1)
const cli = join(dsl, 'node_modules/.cache/verify-rust/cli.mjs')

/** @returns the work folder */
function one(folder, extra, workName) {
  const work = join(root, workName ?? basename(folder))
  const sub = extra.includes('--sub') ? extra[extra.indexOf('--sub') + 1] : '.'
  if (node('scripts/verify-rust/gen.mjs', [folder, work, ...extra]).status !== 0) console.log('gen failed; comparing what exists')
  // A crate inside a repository (ripgrep's crates/ignore) is parsed from its own folder.
  const parseDir = sub === '.' ? folder : join(folder, sub)
  node(cli, [parseDir, work, sub])
  return work
}

if (args[0] === '--all') {
  const base = resolve(args[1])
  const works = ALL.map(([dir, ...rest]) => {
    const name = rest.length % 2 === 1 ? rest.pop() : undefined
    return one(join(base, dir), rest, name)
  })
  node(cli, ['--summary', ...works.filter((w) => existsSync(join(w, 'result.json')))])
} else {
  const folder = resolve(args[0])
  const work = one(folder, ['--bin', '--sub', '--features'].flatMap((f) => (flag(f) ? [f, flag(f)] : [])))
  console.log(readFileSync(join(work, 'report.md'), 'utf8'))
}
