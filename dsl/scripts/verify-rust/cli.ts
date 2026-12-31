// Bundled by build-cli.mjs and run in node: compares one crate with rustdoc JSON and a SCIP index.
// Usage: node cli.mjs <crate folder> <work folder> [sub]   (writes <work folder>/result.json and report.md)
//        node cli.mjs --summary <work folder>...          (prints the tables over several results)
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type { FactList } from '../../src/facts/types'
import { createRustParser } from '../../src/parsers/rust/loadRustParser'
import { parseCrate } from '../../src/parsers/rust/parseCrate'
import { ITEM_KINDS, REASONS, classifyOursOnly, classifyRustdocOnly, itemsOfFactList, matchItems, visibilityDisagrees, type Context, type Item, type Reason } from './items'
import { enclosingFn, judgeLinks, recallOf, scipCalls } from './links'
import { formatCrate, formatSummary, type CrateResult } from './report'
import { flattenRustdoc, type RdDoc } from './rustdoc'
import { decodeScip } from './scip'

const SKIP = new Set(['target', '.git', 'node_modules'])
function readDir(root: string): Map<string, string> {
  const files = new Map<string, string>()
  const walk = (dir: string, prefix: string): void => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name)
      if (statSync(full).isDirectory()) { if (!SKIP.has(name)) walk(full, `${prefix}${name}/`) }
      else if (prefix + name === 'Cargo.toml' || name.endsWith('.rs')) files.set(prefix + name, readFileSync(full, 'utf8'))
    }
  }
  walk(root, '')
  return files
}

const SAMPLE = 15
if (process.argv[2] === '--summary') {
  console.log(formatSummary(process.argv.slice(3).map((w) => JSON.parse(readFileSync(join(w, 'result.json'), 'utf8')) as CrateResult)))
  process.exit(0)
}
const [dir, work, sub = '.'] = process.argv.slice(2)
const require = createRequire(join(process.cwd(), 'package.json'))
const parser = await createRustParser(require.resolve('web-tree-sitter/web-tree-sitter.wasm'), require.resolve('tree-sitter-rust/tree-sitter-rust.wasm'))
const files = readDir(dir)
const list: FactList = parseCrate(files, parser)
const split = new Map<string, string[]>()
const source = (file: string): string[] | undefined => {
  if (!split.has(file)) { const t = files.get(file); if (t === undefined) return undefined; split.set(file, t.split('\n')) }
  return split.get(file)
}

const docDir = join(work, 'target', 'doc')
const jsonFile = existsSync(docDir) ? readdirSync(docDir).find((f) => f.endsWith('.json')) : undefined
const result: Record<string, unknown> = { crate: work.replace(/\\/g, '/').split('/').slice(-1)[0], ourNodes: list.nodes.length, ourLinks: list.links.length, problems: list.problems.length }

const where = (i: Item): string => `${i.file}:${i.line}`
if (jsonFile) {
  const doc = JSON.parse(readFileSync(join(docDir, jsonFile), 'utf8')) as RdDoc
  result.rustdocFormat = doc.format_version
  const ours = itemsOfFactList(list)
  const rustdoc = flattenRustdoc(doc, sub, list.root)
  const m = matchItems(rustdoc, ours)
  const fns = list.nodes.filter((n) => n.kind === 'function' || n.kind === 'method')
  const ctx: Context = { source, insideFn: (file, line) => !!enclosingFn(fns, file, line) }
  // Ancestors for the `cfg` rule: our nodes by id.
  const byId = new Map(list.nodes.map((n) => [n.id, n]))
  const ancestorsOf = (o: Item): Item[] => {
    const out: Item[] = []
    for (let p = o.parent ? byId.get(o.parent) : undefined; p; p = p.parent ? byId.get(p.parent) : undefined) out.push({ id: p.id, kind: 'module', key: p.id, name: p.name, file: p.file, line: p.lines[0], vis: p.visibility, attrs: p.attrs })
    return out
  }
  const kinds: Record<string, unknown> = {}
  const samples: Record<string, string[]> = {}
  const visSamples: string[] = []
  let visCompared = 0
  let visBad = 0
  const visTally: Record<string, number> = {}
  for (const kind of ITEM_KINDS) {
    const both = m.both.filter((p) => p.o.kind === kind)
    const rOnly = m.rOnly.filter((i) => i.kind === kind)
    const oOnly = m.oOnly.filter((i) => i.kind === kind)
    const count = (items: Item[], f: (i: Item) => Reason): Record<string, number> => {
      const c: Record<string, number> = Object.fromEntries(REASONS.map((r) => [r, 0]))
      for (const i of items) c[f(i)]++
      return c
    }
    const rReason = new Map(rOnly.map((i) => [i, classifyRustdocOnly(i, ctx)]))
    const oReason = new Map<Item, Reason>()
    const missing = new Map(m.oOnly.filter((i) => i.id).map((i) => [i.id!, i])) // all kinds: a missing module hides its children
    const reasonOf = (i: Item): Reason => {
      const known = oReason.get(i)
      if (known) return known
      const parent = i.parent ? missing.get(i.parent) : undefined
      const why = classifyOursOnly(i, ancestorsOf(i), ctx, parent ? reasonOf(parent) : undefined)
      oReason.set(i, why)
      return why
    }
    for (const i of oOnly) reasonOf(i)
    const visPairs = both.filter((p) => !p.r.derived && kind !== 'const') // a const fact has no visibility of its own
    const bad = visPairs.filter(visibilityDisagrees)
    visCompared += visPairs.length
    visBad += bad.length
    for (const p of bad) {
      const k = `${kind}: rustdoc ${p.r.vis}, ours ${p.o.vis}`
      visTally[k] = (visTally[k] ?? 0) + 1
    }
    for (const p of bad) if (visSamples.length < 200) visSamples.push(`${kind} ${p.o.key || p.o.name} ${where(p.o)}: rustdoc ${p.r.vis}, ours ${p.o.vis}`)
    kinds[kind] = { both: both.length, rustdocOnly: count(rOnly, (i) => rReason.get(i)!), oursOnly: count(oOnly, (i) => oReason.get(i)!), visCompared: visPairs.length, visDisagree: bad.length }
    // First 15 per category and reason, defects first.
    for (const [side, items, why] of [['rustdoc-only', rOnly, rReason], ['ours-only', oOnly, oReason]] as const) {
      for (const reason of REASONS) {
        const picked = items.filter((i) => why.get(i) === reason).slice(0, SAMPLE)
        if (picked.length) samples[`${kind} | ${side} | ${reason}`] = picked.map((i) => `${i.key || i.name || '(impl)'} ${i.name && i.key ? '' : i.name} ${where(i)}${i.vis ? ` [${i.vis}]` : ''}`)
      }
    }
  }
  result.items = { kinds, visCompared, visDisagree: visBad, visTally, samples, visSamples: visSamples.slice(0, SAMPLE) }
} else result.items = null

const scipFile = join(work, 'index.scip')
if (existsSync(scipFile)) {
  const docs = decodeScip(readFileSync(scipFile))
  const { calls, outside } = scipCalls(docs, list)
  const verdicts = judgeLinks(list, calls)
  const rec = recallOf(list, calls)
  const tally = (cert: string | null): Record<string, number> => {
    const c: Record<string, number> = {}
    for (const v of verdicts) if (cert === null || v.certainty === cert) c[v.verdict] = (c[v.verdict] ?? 0) + 1
    return c
  }
  // Pair level: a link is right when SCIP has any reference from that caller to that target.
  const scipPairs = new Set(calls.map((c) => `${c.caller}|${c.target}`))
  const pairVerdict = (cert: string | null): { links: number; right: number } => {
    const seen = new Set<string>()
    let right = 0
    for (const l of list.links) {
      if (l.kind !== 'calls' || (cert !== null && l.certainty !== cert)) continue
      const k = `${l.from}|${l.to}`
      if (seen.has(k)) continue
      seen.add(k)
      if (scipPairs.has(k)) right++
    }
    return { links: seen.size, right }
  }
  const worst = verdicts.filter((v) => v.verdict.startsWith('wrong')).sort((a, b) => (a.verdict < b.verdict ? 1 : -1)).slice(0, 20)
    .map((v) => `${v.file}:${v.line} ${v.from} -> ${v.to} [${v.certainty}] scip says: ${v.scipTargets.join(', ')}`)
  result.links = {
    scipRefs: calls.length, scipOutsideFns: outside, scipTargetNotNode: calls.filter((c) => c.target === null).length,
    ourCalls: verdicts.length, all: tally(null), proven: tally('proven'), approximate: tally('approximate'),
    pairs: { all: pairVerdict(null), proven: pairVerdict('proven'), approximate: pairVerdict('approximate') },
    recall: { pairs: rec.pairs, found: rec.found, foundProven: rec.foundProven, lines: rec.lines, linesFound: rec.linesFound, srcPairs: rec.srcPairs, srcFound: rec.srcFound },
    worst, missing: rec.missing.slice(0, 20).map((c) => `${c.file}:${c.line} ${c.caller} -> ${c.target}`),
  }
} else result.links = null

writeFileSync(join(work, 'result.json'), JSON.stringify(result, null, 1))
writeFileSync(join(work, 'report.md'), formatCrate(result as unknown as CrateResult))
console.log(`${result.crate}: ${list.nodes.length} nodes, rustdoc ${jsonFile ?? 'none'}, scip ${existsSync(scipFile) ? 'yes' : 'none'}`)
