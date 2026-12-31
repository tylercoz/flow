// Bundled by build-cli.mjs and run in node: reads a crate with our parser and a SCIP index, writes the sidecar.
// Usage: node cli.mjs <crate folder> <work folder> <out file> <rust-analyzer version> <rustc version>
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { cargoVersion } from '../../src/compilerfacts/sidecar'
import { createRustParser } from '../../src/parsers/rust/loadRustParser'
import { parseCrate } from '../../src/parsers/rust/parseCrate'
import { mergeCompilerFacts } from '../../src/compilerfacts/mergeCompilerFacts'
import type { FactList } from '../../src/facts/types'
import { judgeLinks, recallOf, scipCalls } from '../verify-rust/links'
import { readCrateDir } from '../verify-rust/readCrateDir'
import { decodeScip } from '../verify-rust/scip'
import { toSidecar } from './toSidecar'

const [dir, work, out, rustAnalyzer, rustc] = process.argv.slice(2)
const require = createRequire(join(process.cwd(), 'package.json'))
const parser = await createRustParser(require.resolve('web-tree-sitter/web-tree-sitter.wasm'), require.resolve('tree-sitter-rust/tree-sitter-rust.wasm'))
const files = readCrateDir(dir)
const list = parseCrate(files, parser)
const { calls } = scipCalls(decodeScip(readFileSync(join(work, 'index.scip'))), list)
// Our own call links judged against the same SCIP references: what the merge changes.
const score = (l: FactList): string => {
  const v = judgeLinks(l, calls)
  const n = (x: string) => v.filter((i) => i.verdict === x).length
  const wrong = v.filter((i) => i.verdict.startsWith('wrong')).length
  const r = recallOf(l, calls)
  return `links ${v.length}, correct ${n('correct')}, wrong ${wrong}, unverifiable ${n('unverifiable')}, precision ${((100 * n('correct')) / Math.max(1, n('correct') + wrong)).toFixed(1)}%, recall ${((100 * r.found) / Math.max(1, r.pairs)).toFixed(1)}% (${r.found}/${r.pairs} pairs)`
}
const sidecar = toSidecar(calls, { tool: { rustAnalyzer, rustc }, crate: { name: list.root, version: cargoVersion(files.get('Cargo.toml')) } })
writeFileSync(out, JSON.stringify(sidecar))
const merged = mergeCompilerFacts(list, sidecar)
console.log('before:', score(list))
console.log('after: ', score(merged.list), JSON.stringify(merged.stats))
console.log(`${out}: ${(statSync(out).size / 1024).toFixed(0)} KB, ${sidecar.calls.length} calls, ${sidecar.opaque.length} non-node lines`)
