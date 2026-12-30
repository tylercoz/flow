import { sortPaths } from '../../facts/factIds'
import type { FactList, Problem } from '../../facts/types'
import { Collector, type RustParserLike } from './collect'
import { resolveLinks } from './resolveLinks'

function cargoPackage(toml: string): { name?: string; edition?: string } {
  const start = toml.search(/^\[package\]/m)
  if (start < 0) return {}
  const rest = toml.slice(start + '[package]'.length)
  const section = rest.slice(0, Math.max(0, rest.search(/^\[/m)) || undefined)
  return { name: /^\s*name\s*=\s*"([^"]+)"/m.exec(section)?.[1], edition: /^\s*edition\s*=\s*"([^"]+)"/m.exec(section)?.[1] }
}

const MAX_PROBLEMS = 50 // a broken crate would otherwise bury the panel
function capProblems(all: Problem[]): Problem[] {
  if (all.length <= MAX_PROBLEMS) return all
  return [...all.slice(0, MAX_PROBLEMS), { file: '', line: null, message: `${all.length - MAX_PROBLEMS} more problems` }]
}

/**
 * Reads one Cargo package into a fact list. `files` maps a path relative to the package root ('/' separators)
 * to its text; it needs `Cargo.toml` and the files `src/lib.rs` or `src/main.rs` reaches through `mod`.
 * Pure apart from `parser`: no I/O, so tests run it in node.
 */
export function parseCrate(files: ReadonlyMap<string, string>, parser: RustParserLike): FactList {
  const byPath = new Map<string, string>()
  for (const [path, text] of files) byPath.set(path.replace(/\\/g, '/'), text)
  const sorted = sortPaths([...byPath.keys()])
  const rootFile = ['src/lib.rs', 'src/main.rs'].find((p) => byPath.has(p)) ?? null

  const cargo = byPath.has('Cargo.toml') ? cargoPackage(byPath.get('Cargo.toml') ?? '') : {}
  const name = cargo.name?.replace(/-/g, '_') ?? 'crate' // Rust turns `-` in a package name into `_` in paths
  const collector = new Collector(new Map(sorted.map((p) => [p, byPath.get(p) ?? ''])), parser)
  collector.readCrate(name, cargo.edition, rootFile)
  if (!cargo.name) collector.problems.unshift({ file: 'Cargo.toml', line: null, message: byPath.has('Cargo.toml') ? 'no package name in Cargo.toml' : 'Cargo.toml not found' })

  const linked = resolveLinks(collector.nodes, { uses: collector.uses, impls: collector.impls, types: collector.types, calls: collector.calls }, cargo.edition)
  return {
    language: 'rust',
    root: name,
    nodes: [...collector.nodes, ...linked.externals],
    links: linked.links,
    problems: capProblems([...collector.problems, ...linked.problems]),
  }
}
