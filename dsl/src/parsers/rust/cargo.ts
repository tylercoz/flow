export interface CargoBin {
  readonly name: string
  readonly path: string
}

export interface Cargo {
  readonly name?: string
  readonly edition?: string
  readonly editionInherited: boolean
  readonly libPath?: string
  readonly bins: readonly CargoBin[]
  readonly isWorkspace: boolean // a [workspace] table with no [package]
  readonly members: readonly string[] // patterns of [workspace] members
  readonly pathDeps: readonly string[] // folders of dependencies given with `path = "..."`
}

interface Section {
  readonly head: string // `package`, `lib`, `workspace.package`, `[bin]` for each [[bin]]
  readonly body: string
}

/** Cuts the file at its table headers. Comments are dropped. */
function sections(toml: string): Section[] {
  const out: Section[] = []
  let head = ''
  let body: string[] = []
  const flush = () => out.push({ head, body: body.join('\n') })
  for (const raw of toml.split(/\r?\n/)) {
    const line = raw.replace(/(^|\s)#.*$/, '').trim()
    const h = /^\[\[?\s*([^\]]+?)\s*\]\]?$/.exec(line)
    if (h) {
      flush()
      head = line.startsWith('[[') ? `[${h[1]}]` : h[1].replace(/\s+/g, '')
      body = []
    } else body.push(line)
  }
  flush()
  return out
}

const str = (body: string, key: string): string | undefined => new RegExp(`^${key}\\s*=\\s*"([^"]*)"`, 'm').exec(body)?.[1]
const inherits = (body: string, key: string): boolean => new RegExp(`^${key}\\.workspace\\s*=\\s*true|^${key}\\s*=\\s*\\{\\s*workspace\\s*=\\s*true`, 'm').test(body)

/**
 * The few Cargo.toml facts the reader needs, read by pattern, not with a TOML parser.
 * shortcut: no dotted-key tables like `[package.metadata]` and no inline `lib = { path = ".." }`; add a TOML parser if one matters.
 */
export function parseCargo(toml: string): Cargo {
  const all = sections(toml)
  const pkg = all.find((s) => s.head === 'package')
  const ws = all.find((s) => s.head === 'workspace')
  const name = pkg ? str(pkg.body, 'name') : undefined
  let edition = pkg ? str(pkg.body, 'edition') : undefined
  const editionInherited = pkg !== undefined && edition === undefined && inherits(pkg.body, 'edition')
  if (editionInherited) edition = str(all.find((s) => s.head === 'workspace.package')?.body ?? '', 'edition')
  const bins = all
    .filter((s) => s.head === '[bin]')
    .flatMap((s) => {
      const n = str(s.body, 'name')
      const path = str(s.body, 'path') ?? (n === name ? 'src/main.rs' : n ? `src/bin/${n}.rs` : undefined)
      return n && path ? [{ name: n, path }] : []
    })
  const list = /^members\s*=\s*\[([^\]]*)\]/m.exec(ws?.body ?? '')?.[1] ?? ''
  const members = [...list.matchAll(/"([^"]*)"/g)].map((m) => m[1])
  // A line x = { path = ".." } in a dependency table, or path = ".." inside [dependencies.x].
  const pathDeps = all.filter((s) => /(^|\.)(dev-|build-)?dependencies(\.|$)/.test(s.head)).flatMap((s) => [...s.body.matchAll(/\bpath\s*=\s*"([^"]+)"/g)].map((m) => m[1].replace(/^\.\//, '').replace(/\/+$/, '')))
  return { name, edition, editionInherited: editionInherited && edition === undefined, pathDeps, libPath: str(all.find((s) => s.head === 'lib')?.body ?? '', 'path'), bins, isWorkspace: ws !== undefined && pkg === undefined, members }
}

/** Folders that hold files and match a `members` pattern. Unlike `memberFolders` it needs no member Cargo.toml in `paths`. */
export function memberDirs(members: readonly string[], paths: Iterable<string>): string[] {
  const dirs = new Set<string>()
  for (const p of paths) for (let i = p.indexOf('/'); i > 0; i = p.indexOf('/', i + 1)) dirs.add(p.slice(0, i))
  const found = new Set<string>()
  for (const m of members) {
    const re = new RegExp(`^${m.replace(/^\.\//, '').replace(/\/+$/, '').replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`)
    for (const d of dirs) if (re.test(d)) found.add(d)
  }
  return [...found].sort()
}

/** Member crate folders of a workspace: each `members` pattern (a `*` matches one folder name) checked against the Cargo.toml files given. */
export function memberFolders(members: readonly string[], paths: Iterable<string>): string[] {
  const dirs = [...paths].filter((p) => p.endsWith('/Cargo.toml')).map((p) => p.slice(0, -'/Cargo.toml'.length))
  const found = new Set<string>()
  for (const m of members) {
    const re = new RegExp(`^${m.replace(/^\.\//, '').replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`)
    for (const d of dirs) if (re.test(d)) found.add(d)
  }
  return [...found].sort()
}
