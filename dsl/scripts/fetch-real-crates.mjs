// Downloads the real Rust crates listed in real-crates/crates.json into real-crates/<folder>/.
// Skips folders that already hold a Cargo.toml. Needs Node 18+ and a `tar` on PATH (Windows 10+ ships one).
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'real-crates')
const crates = JSON.parse(readFileSync(join(root, 'crates.json'), 'utf8'))
mkdirSync(root, { recursive: true })

let failed = 0
for (const c of crates) {
  const dir = join(root, c.folder)
  if (existsSync(join(dir, 'Cargo.toml'))) {
    console.log(`skip ${c.folder}`)
    continue
  }
  const archive = join(root, `${c.folder}.tmp.tgz`)
  try {
    const res = await globalThis.fetch(c.url)
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${c.url}`)
    writeFileSync(archive, Buffer.from(await res.arrayBuffer()))
    execFileSync('tar', ['-xzf', archive, '-C', root, '--exclude', '*/HomebrewFormula']) // a symlink Windows cannot create
    if (!existsSync(join(dir, 'Cargo.toml'))) throw new Error(`no Cargo.toml in ${c.folder} after extract`)
    console.log(`ok   ${c.folder}`)
  } catch (e) {
    failed++
    console.error(`FAIL ${c.folder}: ${e.message}`)
  } finally {
    rmSync(archive, { force: true })
  }
}
process.exit(failed ? 1 : 0)
