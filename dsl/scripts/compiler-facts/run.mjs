// `npm run facts:rust -- <crate folder> [--out file] [--bin NAME] [--sub PATH] [--features a,b]`
// Runs `rust-analyzer scip` on a copy of the crate and writes `<crate>.flowfacts.json` next to the folder (or to --out).
// Work files go to $VERIFY_RUST_WORK, else <tmp>/flow-verify-rust/<name>: the same copy and index `verify:rust` uses.
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'

const dsl = resolve(import.meta.dirname, '../..')
const args = process.argv.slice(2)
const flag = (name) => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1] }
const folder = resolve(args[0])
const sub = flag('--sub')
const out = resolve(flag('--out') ?? join(folder, '..', `${basename(folder)}${sub ? `-${basename(sub)}` : ''}.flowfacts.json`))
const work = join(process.env.VERIFY_RUST_WORK ?? join(tmpdir(), 'flow-verify-rust'), `facts-${basename(folder)}${sub ? `-${basename(sub)}` : ''}`)
const node = (script, argv) => spawnSync(process.execPath, [script, ...argv], { cwd: dsl, stdio: 'inherit' })
const version = (cmd, argv) => (spawnSync(cmd, argv, { encoding: 'utf8' }).stdout ?? '').trim()

const extra = ['--bin', '--sub', '--features'].flatMap((f) => (flag(f) ? [f, flag(f)] : []))
if (node('scripts/verify-rust/gen.mjs', [folder, work, ...extra, '--no-rustdoc']).status !== 0) process.exit(1)
if (node('scripts/compiler-facts/build-cli.mjs', []).status !== 0) process.exit(1)
// A crate inside a repository (ripgrep's crates/ignore) is read from its own folder.
const parseDir = sub ? join(folder, sub) : folder
const cli = join(dsl, 'node_modules/.cache/compiler-facts/cli.mjs')
process.exit(node(cli, [parseDir, work, out, version('rust-analyzer', ['--version']), version('rustc', ['--version'])]).status ?? 1)
