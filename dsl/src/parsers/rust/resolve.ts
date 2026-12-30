// Name resolution for one crate (code-model.md section 3): which node does a path name?
// Syntax only. Looks at a module's own items, its `use` lines and its glob imports. No macros, no inference.

export interface ScopeNode {
  readonly id: string
  readonly kind: string
  readonly name: string
  readonly parent: string | null
}

/** One flattened `use` binding: `use a::{b, c as d}` is two of these. A trailing `self` is already dropped. */
export interface UseDecl {
  readonly module: string
  readonly path: readonly string[]
  readonly alias: string | null
  readonly glob: boolean
  readonly file: string
  readonly line: number
}

export interface ImplDecl {
  readonly id: string
  readonly module: string
  /** Path of the base type (`&Foo<T>` gives `['Foo']`), or null when it has none (tuples, slices). */
  readonly target: readonly string[] | null
  readonly trait: readonly string[] | null
  /** Type parameters of the impl: a path starting with one of them names no item. */
  readonly generics: readonly string[]
  readonly file: string
  readonly line: number
}

/** `rest` holds the segments left after the first non-module node: `Point::new` gives Point, ['new']. */
export interface Resolved {
  readonly id: string
  readonly external: boolean
  readonly rest: readonly string[]
}

const CONTAINERS = new Set(['package', 'module'])
const TYPE_KINDS = new Set(['struct', 'enum', 'trait'])

export class NameResolver {
  private readonly byId = new Map<string, ScopeNode>()
  private readonly children = new Map<string, Map<string, ScopeNode>>()
  private readonly usesOf = new Map<string, UseDecl[]>()
  private readonly implById = new Map<string, ImplDecl>()
  private readonly methodsOfImpl = new Map<string, ScopeNode[]>()
  private readonly methodsByName = new Map<string, string[]>()
  private readonly targetCache = new Map<string, string | null>()
  private readonly traitCache = new Map<string, string | null>()
  private readonly edition: string | undefined
  readonly root: string

  constructor(nodes: readonly ScopeNode[], uses: readonly UseDecl[], impls: readonly ImplDecl[], edition?: string) {
    this.edition = edition
    let root = ''
    for (const n of nodes) {
      this.byId.set(n.id, n)
      if (n.parent === null && n.kind === 'package') root = n.id
      if (n.parent !== null) {
        const siblings = this.children.get(n.parent) ?? new Map<string, ScopeNode>()
        if (!siblings.has(n.name)) siblings.set(n.name, n) // first one wins; a #2 twin is the same item for lookup
        this.children.set(n.parent, siblings)
      }
      if (n.kind === 'method') {
        this.methodsByName.set(n.name, [...(this.methodsByName.get(n.name) ?? []), n.id])
        this.methodsOfImpl.set(n.parent ?? '', [...(this.methodsOfImpl.get(n.parent ?? '') ?? []), n])
      }
    }
    this.root = root
    for (const u of uses) this.usesOf.set(u.module, [...(this.usesOf.get(u.module) ?? []), u])
    for (const i of impls) this.implById.set(i.id, i)
  }

  kindOf(id: string): string | undefined {
    return this.byId.get(id)?.kind
  }

  /** Resolves `path` as written inside `module`. `use` paths may start with an external crate name. */
  resolvePath(module: string, path: readonly string[], mode: 'use' | 'ref' = 'ref'): Resolved | null {
    return this.resolveIn(module, path, mode, new Set())
  }

  /** Type an impl is for, when it is a struct, enum or trait of this crate. */
  typeOfImpl(implId: string): string | null {
    return this.implSide(implId, this.targetCache, (i) => i.target)
  }

  traitOfImpl(implId: string): string | null {
    return this.implSide(implId, this.traitCache, (i) => i.trait)
  }

  /** Methods named `name` in impls of the type (or, for a trait, in impls of the trait). */
  methodsOf(typeId: string, name: string): string[] {
    const viaTrait = this.kindOf(typeId) === 'trait'
    const out: string[] = []
    for (const impl of this.implById.values()) {
      if ((viaTrait ? this.traitOfImpl(impl.id) : this.typeOfImpl(impl.id)) !== typeId) continue
      out.push(...this.methodsIn(impl.id, name))
    }
    return out
  }

  methodsIn(implId: string, name: string): string[] {
    return (this.methodsOfImpl.get(implId) ?? []).filter((m) => m.name === name).map((m) => m.id)
  }

  methodsNamed(name: string): readonly string[] {
    return this.methodsByName.get(name) ?? []
  }

  private implSide(implId: string, cache: Map<string, string | null>, pick: (i: ImplDecl) => readonly string[] | null): string | null {
    const cached = cache.get(implId)
    if (cached !== undefined) return cached
    const impl = this.implById.get(implId)
    const path = impl ? pick(impl) : null
    let result: string | null = null
    if (impl && path && !impl.generics.includes(path[0])) {
      const r = this.resolvePath(impl.module, path)
      if (r && !r.external && r.rest.length === 0 && TYPE_KINDS.has(this.kindOf(r.id) ?? '')) result = r.id
    }
    cache.set(implId, result)
    return result
  }

  private parentModule(module: string): string | null {
    const parent = this.byId.get(module)?.parent
    return parent == null ? null : parent
  }

  private resolveIn(module: string, path: readonly string[], mode: 'use' | 'ref', seen: Set<UseDecl>): Resolved | null {
    if (path.length === 0) return null
    const head = path[0]
    let cur: Resolved | null
    let next = 1
    if (head === 'crate') cur = { id: this.root, external: false, rest: [] }
    else if (head === 'self') cur = { id: module, external: false, rest: [] }
    else if (head === 'super') {
      let m: string | null = module
      next = 0
      while (path[next] === 'super' && m !== null) {
        m = this.parentModule(m)
        next += 1
      }
      if (m === null) return null
      cur = { id: m, external: false, rest: [] }
    } else {
      // Edition 2015 `use` paths start at the crate root; later editions start in the current module.
      const start = mode === 'use' && this.edition === '2015' ? this.root : module
      cur = this.lookup(start, head, seen)
      if (!cur && mode === 'use') return { id: head, external: true, rest: path.slice(1) }
    }
    return cur ? this.walk(cur, path.slice(next), seen) : null
  }

  private walk(start: Resolved, segments: readonly string[], seen: Set<UseDecl>): Resolved | null {
    let cur = start
    let rest = segments
    while (rest.length > 0 && !cur.external && cur.rest.length === 0 && CONTAINERS.has(this.kindOf(cur.id) ?? '')) {
      const found = this.lookup(cur.id, rest[0], seen)
      if (!found) return null
      cur = found
      rest = rest.slice(1)
    }
    return { id: cur.id, external: cur.external, rest: [...cur.rest, ...rest] }
  }

  /** A name visible in `module`: its own items, then `use` bindings, then glob imports. */
  private lookup(module: string, name: string, seen: Set<UseDecl>): Resolved | null {
    const child = this.children.get(module)?.get(name)
    if (child) return { id: child.id, external: false, rest: [] }
    const decls = this.usesOf.get(module) ?? []
    for (const d of decls) {
      if (d.glob || (d.alias ?? d.path[d.path.length - 1]) !== name || seen.has(d)) continue
      seen.add(d) // a `use` that names itself would loop
      const r = this.resolveIn(d.module, d.path, 'use', seen)
      if (r) return r
    }
    for (const d of decls) {
      if (!d.glob || seen.has(d)) continue
      seen.add(d)
      const target = this.resolveIn(d.module, d.path, 'use', seen)
      if (target && !target.external && target.rest.length === 0 && CONTAINERS.has(this.kindOf(target.id) ?? '')) {
        const r = this.lookup(target.id, name, seen)
        if (r) return r
      }
    }
    return null
  }
}
