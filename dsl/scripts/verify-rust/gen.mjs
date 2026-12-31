// Runs the real Rust tools on a copy of a crate: rustdoc JSON (nightly) and a SCIP index (rust-analyzer).
// Usage: node gen.mjs <crate folder> <work folder> [--bin NAME] [--sub path/in/crate] [--features a,b] [--no-rustdoc]
// The crate is copied first, because cargo writes into the folder it builds (never build inside real-crates).
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { delimiter, join, resolve } from 'node:path'

const args = process.argv.slice(2)
const flag = (name) => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1] }
const [src, work] = args.map((a) => (a.startsWith('--') ? null : a))
const bin = flag('--bin')
const sub = flag('--sub') ?? '.'
const features = flag('--features')
const TEN_MIN = 10 * 60 * 1000

const copy = join(work, 'src')
if (!existsSync(copy)) cpSync(resolve(src), copy, { recursive: true, filter: (p) => !/[\\/](target|\.git)$/.test(p) })
const target = join(work, 'target')
mkdirSync(target, { recursive: true })
const cwd = join(copy, sub)
const cargoBin = join(process.env.CARGO_HOME ?? join(process.env.USERPROFILE ?? process.env.HOME ?? '', '.cargo'), 'bin')
const path = `${cargoBin}${delimiter}${process.env.Path ?? process.env.PATH ?? ''}`
const env = { ...process.env, CARGO_TARGET_DIR: target, PATH: path, Path: path }

function run(cmd, argv, timeout) {
  const t0 = Date.now()
  const r = spawnSync(cmd, argv, { cwd, env, encoding: 'utf8', timeout, maxBuffer: 1 << 28 })
  const tail = (s) => (s ?? '').split('\n').slice(-8).join('\n')
  console.log(`${cmd} ${argv.slice(0, 4).join(' ')} -> exit ${r.status} in ${Math.round((Date.now() - t0) / 1000)} s`)
  if (r.status !== 0) console.log(tail(r.stderr))
  return r.status === 0
}

// Features: both tools read the crate's own default list, so the copy's Cargo.toml gets the extra features as defaults.
// (rust-analyzer scip ignores rust-analyzer.toml.)
function enableFeatures() {
  const manifest = join(cwd, 'Cargo.toml')
  const text = readFileSync(manifest, 'utf8')
  const list = `default = [${features.split(',').map((f) => JSON.stringify(f)).join(', ')}]`
  const next = /^default\s*=.*$/m.test(text) ? text.replace(/^default\s*=.*$/m, list) : text.replace(/^\[features\]/m, `[features]\n${list}`)
  writeFileSync(manifest, next)
}
if (features) enableFeatures()
// Rustdoc JSON. --document-private-items and --document-hidden-items so every item is in the file (the parser reads #[doc(hidden)] items too); default features.
const doc = ['+nightly', 'rustdoc', bin ? '--bin' : '--lib', ...(bin ? [bin] : []), '--', '-Z', 'unstable-options', '--output-format', 'json', '--document-private-items', '--document-hidden-items']
const docOk = args.includes('--no-rustdoc') || run('cargo', doc, TEN_MIN)
const json = existsSync(join(target, 'doc')) ? readdirSync(join(target, 'doc')).filter((f) => f.endsWith('.json')) : []
if (!args.includes('--no-rustdoc')) console.log('rustdoc json:', docOk ? json.map((f) => `${f} ${Math.round(statSync(join(target, 'doc', f)).size / 1024)} KB`).join(', ') : 'FAILED')

// SCIP. rust-analyzer runs build scripts, so it needs the linker config too.
const scip = join(work, 'index.scip')
const scipOk = existsSync(scip) || run('rust-analyzer', ['scip', '.', '--output', scip], 2 * TEN_MIN) // an index is kept; delete it to redo
console.log('scip:', scipOk && existsSync(scip) ? `${Math.round(statSync(scip).size / 1024)} KB` : 'FAILED')
