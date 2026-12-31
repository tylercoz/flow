import { sortPaths } from '../../facts/factIds'
import type { FactList, Problem } from '../../facts/types'
import { memberDirs, memberFolders, parseCargo, type Cargo } from './cargo'
import { Collector, type RustParserLike } from './collect'
import { resolveLinks } from './resolveLinks'

const MAX_PROBLEMS = 50 // a broken crate would otherwise bury the panel
function capProblems(all: Problem[]): Problem[] {
  if (all.length <= MAX_PROBLEMS) return all
  return [...all.slice(0, MAX_PROBLEMS), { file: '', line: null, message: `${all.length - MAX_PROBLEMS} more problems` }]
}

const MAX_SKIPPED_LISTED = 20 // per kind; the first problem holds the full count

/** Why a file no `mod` reaches is not part of the chart, when Cargo says so. */
function unreadReason(path: string, cargo: Cargo, root: string, others: readonly string[]): string {
  if (path === 'build.rs') return 'build script'
  const pkg = others.filter((d) => path.startsWith(`${d}/`)).sort((a, b) => b.length - a.length)[0]
  if (pkg) return `belongs to another package: ${pkg}`
  const bin = cargo.bins.find((b) => b.path === path)
  if (bin) return `binary target \`${bin.name}\``
  const dir = /^src\/bin\/([^/]+?)(\.rs|\/main\.rs)$/.exec(path)
  if (dir) return `binary target \`${dir[1]}\``
  if (path === 'src/main.rs' && root !== path) return `binary target \`${cargo.name ?? 'main'}\``
  if (/^(tests|benches|examples)\//.test(path)) return 'test, bench or example in a subfolder'
  return 'no `mod` reaches it'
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

  const cargo = parseCargo(byPath.get('Cargo.toml') ?? '')
  if (cargo.isWorkspace) {
    const members = memberFolders(cargo.members, sorted)
    const open = members.length > 0 ? `Open one member folder: ${members.join(', ')}` : 'Open a member folder.'
    const root = new Collector(new Map(), parser)
    root.readCrate('crate', undefined, null)
    return { language: 'rust', root: 'crate', nodes: root.nodes, links: [], problems: [{ file: 'Cargo.toml', line: null, message: `Cargo workspace, not a crate. ${open}` }] }
  }
  // A folder of crates (ripgrep's `crates/`): no Cargo.toml here, so no crate. The app lists the members.
  if (!byPath.has('Cargo.toml')) {
    const dirs = sorted.filter((p) => p.endsWith('/Cargo.toml')).map((p) => p.slice(0, -'/Cargo.toml'.length))
    const crates = dirs.filter((d) => !dirs.some((o) => d.startsWith(`${o}/`)))
    if (crates.length > 0) {
      const root = new Collector(new Map(), parser)
      root.readCrate('crate', undefined, null)
      return { language: 'rust', root: 'crate', nodes: root.nodes, links: [], problems: [{ file: '', line: null, message: `not a crate: contains ${crates.length} crates. Open one: ${crates.join(', ')}`, members: crates }] }
    }
  }
  // A [lib] path wins, then src/lib.rs, then the binaries.
  const rootFile = [cargo.libPath ?? 'src/lib.rs', 'src/main.rs', ...cargo.bins.map((b) => b.path)].find((p) => byPath.has(p)) ?? null
  const name = cargo.name?.replace(/-/g, '_') ?? 'crate' // Rust turns `-` in a package name into `_` in paths
  const collector = new Collector(new Map(sorted.map((p) => [p, byPath.get(p) ?? ''])), parser)
  collector.readCrate(name, cargo.edition, rootFile)
  if (!cargo.name) collector.problems.unshift({ file: 'Cargo.toml', line: null, message: byPath.has('Cargo.toml') ? 'no package name in Cargo.toml' : 'no Cargo.toml found in this folder' })
  if (cargo.editionInherited) collector.problems.push({ file: 'Cargo.toml', line: null, message: 'edition is inherited from a workspace Cargo.toml that is not in this folder' })

  // Members of a root package that is also a workspace, and path dependencies: their files are other packages, not unread code.
  const others = [...new Set([...memberDirs(cargo.members, sorted), ...cargo.pathDeps])].filter((d) => d !== '' && d !== '.')
  if (cargo.name && others.length > 0) collector.problems.push({ file: 'Cargo.toml', line: null, message: `other packages, not read: ${others.join(', ')}` })

  const unread = rootFile === null ? [] : sorted.filter((p) => p.endsWith('.rs') && !collector.read.has(p))
  const skipped: Problem[] = [
    ...unread.slice(0, MAX_SKIPPED_LISTED).map((p) => ({ file: p, line: null, message: `file not read: ${unreadReason(p, cargo, rootFile ?? '', others)}` })),
    ...(unread.length > MAX_SKIPPED_LISTED ? [{ file: '', line: null, message: `${unread.length - MAX_SKIPPED_LISTED} more files not read` }] : []),
    ...collector.skippedMacros.slice(0, MAX_SKIPPED_LISTED),
    ...(collector.skippedMacros.length > MAX_SKIPPED_LISTED ? [{ file: '', line: null, message: `${collector.skippedMacros.length - MAX_SKIPPED_LISTED} more macro calls not read` }] : []),
  ]
  // First, so the 50-problem cap never cuts it and the chart can show the count.
  const summary: Problem[] = unread.length + collector.skippedMacros.length > 0 ? [{ file: rootFile ?? 'Cargo.toml', line: null, message: `skipped: ${unread.length} files and ${collector.skippedMacros.length} macro calls not read` }] : []

  const linked = resolveLinks(collector.nodes, { uses: collector.uses, impls: collector.impls, types: collector.types, calls: collector.calls }, cargo.edition)
  return {
    language: 'rust',
    root: name,
    nodes: [...collector.nodes.map((n) => (linked.unresolved.has(n.id) ? { ...n, data: { ...n.data, unresolvedCalls: linked.unresolved.get(n.id) } } : n)), ...linked.externals],
    links: linked.links,
    problems: capProblems([...summary, ...collector.problems, ...skipped, ...linked.problems]),
  }
}
