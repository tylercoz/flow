import type { Certainty, FactLink, FactNode, Problem } from '../../facts/types'
import { NameResolver, type ImplDecl, type UseDecl } from './resolve'
import { COMMON_METHODS, STD_TYPES, typePathOf, type Recv } from './resolveReceiver'

/** A type path written in a signature, field or `let`. */
export interface TypeRef {
  readonly from: string
  readonly module: string
  readonly impl: string | null // enclosing impl, for `Self`
  readonly generics: readonly string[]
  readonly path: readonly string[]
  /** `error`: the E of `Result<_, E>`. `errorAlias`: the path of `io::Result<T>`, which has no E. */
  readonly role: 'type' | 'error' | 'errorAlias'
  readonly file: string
  readonly line: number
}

/** A call in a body. Exactly one of `path` and `method` is set. */
export interface CallRef {
  readonly from: string
  readonly module: string
  readonly impl: string | null
  readonly generics: readonly string[]
  readonly path: readonly string[] | null // `a::f(..)`
  readonly method: string | null // `x.m(..)`
  readonly inClosure: boolean
  /** Receiver of a method call, when the function body says what it is (see resolveReceiver.ts). */
  readonly recv?: Recv | null
  readonly file: string
  readonly line: number
}

export interface RawRefs {
  readonly uses: readonly UseDecl[]
  readonly impls: readonly ImplDecl[]
  readonly types: readonly TypeRef[]
  readonly calls: readonly CallRef[]
}

/** More same-named methods than this: the call links to the first few. */
export const MAX_METHOD_TARGETS = 8
/** An unknown receiver is linked by method name only when at most this many targets (types or traits) have it. */
const MAX_GUESSED_TARGETS = 2

const TYPE_KINDS = new Set(['struct', 'enum', 'trait'])
/** Trait methods that by convention return Self: Foo::default(), Foo::from(x), Rng::seed_from_u64(1). */
const TRAIT_CTORS = /^(?:default|from|from_seed|seed_from_u64|from_entropy|from_iter)$/

/** io::Result<Foo, E> and Option<Foo> give Foo: what ? or .unwrap() leaves. Anything else is returned as it is (so it is not a Foo). */
function okType(returns: string): string {
  const m = /^(?:\w+::)*(?:Result|Option)\s*<\s*([^,<>]*(?:<[^<>]*>)?[^,<>]*)/.exec(returns.trim())
  return m ? m[1] : '_'
}

function externalNode(name: string): FactNode {
  return { id: name, kind: 'external', name, parent: null, file: '', lines: [0, 0], visibility: 'pub', attrs: [], isTest: false, doc: null, data: {} }
}

export function resolveLinks(nodes: readonly FactNode[], refs: RawRefs, edition?: string): { links: FactLink[]; externals: FactNode[]; problems: Problem[]; notes: Problem[]; unresolved: Map<string, number> } {
  const resolver = new NameResolver(nodes, refs.uses, refs.impls, edition)
  const taken = new Set(nodes.map((n) => n.id))
  const externals = new Map<string, FactNode>()
  const problems: Problem[] = []
  const unresolved = new Map<string, number>() // calls per function dropped because the receiver is unknown and the name is too common
  const notes: Problem[] = [] // informational: kept out of the problem list
  const links = new Map<string, FactLink>()

  const add = (from: string, to: string, kind: string, certainty: Certainty, file: string, line: number) => {
    const key = `${from}\0${to}\0${kind}`
    const old = links.get(key)
    if (!old) links.set(key, { from, to, kind, certainty, file, line })
    else if (old.certainty === 'approximate' && certainty === 'proven') links.set(key, { ...old, certainty })
  }
  const external = (name: string): string => {
    if (!taken.has(name) && !externals.has(name)) externals.set(name, externalNode(name))
    return name
  }
  const certain = (ok: boolean): Certainty => (ok ? 'proven' : 'approximate')

  for (const u of refs.uses) {
    const r = resolver.resolvePath(u.module, u.path, 'use')
    if (!r) continue
    const to = r.external ? external(r.id) : r.id
    if (to !== u.module) add(u.module, to, 'imports', certain(!u.glob), u.file, u.line)
  }

  for (const i of refs.impls) {
    if (!i.trait) continue // an inherent impl has no implements link
    const trait = resolver.traitOfImpl(i.id) // null for an external trait such as Display: the type link stays
    if (trait) add(i.id, trait, 'implements', 'proven', i.file, i.line)
    const target = resolver.typeOfImpl(i.id) // null for a blanket impl: only the trait is linked
    if (target) add(i.id, target, 'implements', 'proven', i.file, i.line)
  }

  for (const t of refs.types) {
    let id: string
    let isExternal = false
    let proven: boolean
    if (t.path[0] === 'Self') {
      const self = t.impl ? resolver.typeOfImpl(t.impl) : null
      if (!self) continue
      id = self
      proven = false
    } else if (t.generics.includes(t.path[0])) {
      continue
    } else {
      const r = resolver.resolvePath(t.module, t.path)
      if (!r) continue
      id = r.id
      isExternal = r.external
      proven = r.rest.length === 0
    }
    if (t.role === 'type') {
      if (!isExternal && TYPE_KINDS.has(resolver.kindOf(id) ?? '')) add(t.from, id, 'uses type', certain(proven), t.file, t.line)
    } else if (isExternal) {
      add(t.from, external(id), 'returns error', certain(proven), t.file, t.line)
    } else if (t.role === 'error' && TYPE_KINDS.has(resolver.kindOf(id) ?? '')) {
      add(t.from, id, 'returns error', certain(proven), t.file, t.line)
    }
  }

  const byId = new Map(nodes.map((n) => [n.id, n]))
  const moduleOf = (id: string): string | null => {
    let m = byId.get(id)?.parent ?? null
    while (m && byId.get(m)?.kind !== 'module' && byId.get(m)?.kind !== 'package') m = byId.get(m)?.parent ?? null
    return m
  }
  /** The tests/, benches/ or examples/ file a node sits in: each is its own crate, so it reaches only itself and the library. null: the library. */
  const targetOf = (id: string): string | null => {
    for (let cur = byId.get(id); cur; cur = cur.parent === null ? undefined : byId.get(cur.parent)) {
      const parent = cur.parent === null ? undefined : byId.get(cur.parent)
      if (parent && parent.parent !== null && byId.get(parent.parent)?.parent === null && parent.kind === 'module' && parent.isTest && /^(tests|benches|examples)\//.test(cur.file)) return cur.id
    }
    return null
  }
  // A method name that two crate traits declare: a call by name alone cannot tell which trait (rand's Rng::sample and Distribution::sample).
  const traitsDeclaring = new Map<string, string[]>()
  for (const n of nodes) for (const s of n.kind === 'trait' ? (n.data.signatures ?? []) : []) traitsDeclaring.set(s.name, [...(traitsDeclaring.get(s.name) ?? []), n.id])
  /**
   * What a call can reach when `ids` are all the methods it could name. One method: it, proven. Several: the call cannot tell them apart
   * (From<u8> and From<u16>, one impl per type), so it is never proven, and impl methods of one trait become that trait (none when the trait is not in this crate).
   * With `byName` the receiver is unknown, so even one impl method is only a guess and becomes its trait.
   */
  const settle = (ids: readonly string[], byName = false): { targets: string[]; proven: boolean } => {
    if (ids.length <= 1 && !byName) return { targets: [...ids], proven: ids.length === 1 }
    const out = new Set<string>()
    for (const id of ids) {
      const impl = byId.get(id)?.parent
      if (impl == null || byId.get(impl)?.data.trait == null) out.add(id)
      else {
        const trait = resolver.traitOfImpl(impl)
        if (trait) out.add(trait)
      }
    }
    return { targets: [...out].slice(0, MAX_METHOD_TARGETS), proven: false }
  }
  type Known = { id: string } | 'foreign' | 'dyn' | null // a crate type, a type from outside the crate, a type parameter or dyn/impl Trait, or unknown

  /** The type a receiver (or a value's type path) names. */
  const typeOf = (c: CallRef, r: Recv, depth = 0): Known => {
    if (depth > 6) return null
    if (r.k === 'dyn') return 'dyn'
    if (r.k === 'self') {
      const self = c.impl ? resolver.typeOfImpl(c.impl) : null
      return self ? { id: self } : null
    }
    if (r.k === 'field') {
      const base = typeOf(c, r.base, depth + 1)
      if (!base || base === 'dyn') return null
      if (base === 'foreign') return base
      const owner = byId.get(base.id)
      const field = owner?.data.fields?.find((f) => f.name === r.name)
      const path = field ? typePathOf(field.type) : null
      if (!owner || !path) return null
      const module = moduleOf(owner.id)
      const named = module ? namedType(module, path, []) : null
      // shortcut: an unresolved one-letter field type (sink: S) is read as a type parameter of the struct, whose generics the facts do not keep; upgrade by storing them.
      return named ?? (path.length === 1 && /^[A-Z]\d?$/.test(path[0]) ? 'dyn' : null)
    }
    if (r.k === 'call') {
      const base = typeOf(c, r.base, depth + 1)
      // shortcut: a builder-style call on an outside type (`h2::Builder::new().window(1)`) stays outside; std accessors (`get`, `unwrap`, `iter`) may hand back a crate type, so they end the chain as unknown. Upgrade by reading return types of outside items.
      // A test or example target names its own crate as an outside one, so the rule would drop right links there.
      if (base === 'foreign') return COMMON_METHODS.has(r.name) || c.from.includes('#target') ? null : 'foreign'
      return base && base !== 'dyn' ? returnTypeOf(resolver.methodsOf(base.id, r.name), depth, r.tried) : null
    }
    if (r.k === 'fcall') return functionReturn(c, r.path, depth, r.tried)
    if (r.path[0] === 'Self' && r.path.length !== 1) return null
    const t = r.path[0] === 'Self' ? typeOf(c, { k: 'self' }, depth + 1) : namedType(c.module, r.path, c.generics)
    if (!t && r.ctor) return functionReturn(c, [...r.path, r.ctor], depth, r.tried) // `module::f(..)`
    if (!t || t === 'foreign' || t === 'dyn' || !r.ctor) return t === 'dyn' && r.ctor ? null : t
    // `Type::ctor(..)` is a Type only when ctor returns it (or `Result<Type, _>` before a `?`).
    const returned = resolver.methodsOf(t.id, r.ctor).map((m) => byId.get(m)?.data.returns ?? '')
    const ownName = t.id.split('::').pop() ?? ''
    const isOwn = (s: string) => new RegExp(`^(Self|${ownName.replace(/\W/g, '')})\\b`).test(s)
    const ok = (s: string) => (r.tried ? /^(?:\w+::)*(?:Result|Option)\s*<\s*(?:Self|\w+)/.test(s) && isOwn(s.slice(s.indexOf('<') + 1).trim()) : isOwn(s))
    // shortcut: a constructor the crate does not define (Default::default, SeedableRng::seed_from_u64) is trusted by its name; read trait signatures when this misleads.
    if (returned.length === 0) return !r.tried && TRAIT_CTORS.test(r.ctor) ? t : null
    return returned.every(ok) ? t : null
  }

  /** The one crate type (or 'foreign') every method in `ids` returns; null when they differ or it is not a plain type. */
  const returnTypeOf = (ids: readonly string[], depth: number, tried = false): Known => {
    let out: Known = null
    for (const id of ids) {
      const m = byId.get(id)
      const path = m?.data.returns ? typePathOf(tried ? okType(m.data.returns) : m.data.returns) : null
      if (!m || !path) return null
      let k: Known
      if (path[0] === 'Self') k = path.length === 1 && m.parent ? ((s) => (s ? { id: s } : null))(resolver.typeOfImpl(m.parent)) : null
      else {
        const module = moduleOf(m.id)
        k = module ? namedType(module, path, []) : null
      }
      if (!k || k === 'dyn' || depth > 6) return null
      if (out && (out === 'foreign' || k === 'foreign' ? out !== k : out.id !== k.id)) return null
      out = k
    }
    return out
  }
  const functionReturn = (c: CallRef, path: readonly string[], depth: number, tried = false): Known => {
    const r = resolver.resolvePath(c.module, path)
    return r && !r.external && r.rest.length === 0 && resolver.kindOf(r.id) === 'function' ? returnTypeOf([r.id], depth, tried) : null
  }

  const namedType = (module: string, path: readonly string[], generics: readonly string[]): Known => {
    if (generics.includes(path[0])) return path.length === 1 ? 'dyn' : null
    if (path[0] === '[]') return 'foreign'
    const r = resolver.resolvePath(module, path)
    if (!r) return STD_TYPES.has(path[path.length - 1]) ? 'foreign' : null
    if (r.external) return 'foreign'
    if (r.rest.length === 0 && (resolver.kindOf(r.id) === 'struct' || resolver.kindOf(r.id) === 'enum')) return { id: r.id }
    return null
  }

  for (const c of refs.calls) {
    let targets: readonly string[] = []
    let proven = false
    if (c.method !== null) {
      const known = c.recv ? typeOf(c, c.recv) : null
      if (known === 'foreign') continue // `v.len()` on a std type is no call into this crate
      if (known && known !== 'dyn') {
        ;({ targets, proven } = settle(resolver.methodsOf(known.id, c.method)))
      } else if (known === 'dyn') {
        // A type parameter or dyn/impl Trait receiver can be any implementor: link the trait that declares the method, never one impl.
        if (!COMMON_METHODS.has(c.method)) targets = (traitsDeclaring.get(c.method) ?? []).slice(0, MAX_METHOD_TARGETS)
      } else if (!COMMON_METHODS.has(c.method) && (traitsDeclaring.get(c.method)?.length ?? 0) < 2) {
        const home = targetOf(c.from)
        const reachable = resolver.methodsNamed(c.method).filter((m) => { const t = targetOf(m); return t === null || t === home })
        targets = settle(reachable, true).targets
        // shortcut: a name on three or more types says nothing; upgrade with receiver inference.
        if (targets.length > MAX_GUESSED_TARGETS) {
          targets = []
          unresolved.set(c.from, (unresolved.get(c.from) ?? 0) + 1)
        }
        if (reachable.length > 1) notes.push({ file: c.file, line: c.line, message: `.${c.method}() could be any of ${reachable.length} methods; linked ${targets.length}` })
      }
    } else if (c.path && c.path[0] === 'Self') {
      const self = c.impl ? resolver.typeOfImpl(c.impl) : null
      if (c.path.length === 2) {
        ;({ targets, proven } = settle(self ? resolver.methodsOf(self, c.path[1]) : c.impl ? resolver.methodsIn(c.impl, c.path[1]) : []))
      }
    } else if (c.path && !c.generics.includes(c.path[0])) {
      const r = resolver.resolvePath(c.module, c.path)
      const kind = r && !r.external ? resolver.kindOf(r.id) : undefined
      if (r && kind === 'function' && r.rest.length === 0) {
        targets = [r.id]
        proven = true
      } else if (r && (kind === 'struct' || kind === 'enum') && r.rest.length === 1) {
        ;({ targets, proven } = settle(resolver.methodsOf(r.id, r.rest[0])))
      } else if (r && kind === 'trait' && r.rest.length === 1 && (traitsDeclaring.get(r.rest[0]) ?? []).includes(r.id)) {
        targets = [r.id] // `Trait::m(x)`: dispatch is unknown, so the trait, approximate
      }
    }
    for (const to of targets) add(c.from, to, 'calls', certain(proven), c.file, c.line)
  }
  return { links: [...links.values()], externals: [...externals.values()], problems, notes, unresolved }
}
