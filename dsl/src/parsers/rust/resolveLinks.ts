import type { Certainty, FactLink, FactNode, Problem } from '../../facts/types'
import { NameResolver, type ImplDecl, type UseDecl } from './resolve'
import type { Recv } from './resolveReceiver'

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

/** More same-named methods than this: the call links to the first few and a problem is recorded. */
export const MAX_METHOD_TARGETS = 8

const TYPE_KINDS = new Set(['struct', 'enum', 'trait'])

function externalNode(name: string): FactNode {
  return { id: name, kind: 'external', name, parent: null, file: '', lines: [0, 0], visibility: 'pub', attrs: [], isTest: false, doc: null, data: {} }
}

export function resolveLinks(nodes: readonly FactNode[], refs: RawRefs, edition?: string): { links: FactLink[]; externals: FactNode[]; problems: Problem[] } {
  const resolver = new NameResolver(nodes, refs.uses, refs.impls, edition)
  const taken = new Set(nodes.map((n) => n.id))
  const externals = new Map<string, FactNode>()
  const problems: Problem[] = []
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

  for (const c of refs.calls) {
    let targets: readonly string[] = []
    let proven = false
    if (c.method !== null) {
      targets = resolver.methodsNamed(c.method)
      if (targets.length > MAX_METHOD_TARGETS) {
        problems.push({ file: c.file, line: c.line, message: `.${c.method}() matches ${targets.length} methods; linked the first ${MAX_METHOD_TARGETS}` })
        targets = targets.slice(0, MAX_METHOD_TARGETS)
      }
    } else if (c.path && c.path[0] === 'Self') {
      const self = c.impl ? resolver.typeOfImpl(c.impl) : null
      if (c.path.length === 2) targets = self ? resolver.methodsOf(self, c.path[1]) : c.impl ? resolver.methodsIn(c.impl, c.path[1]) : []
    } else if (c.path && !c.generics.includes(c.path[0])) {
      const r = resolver.resolvePath(c.module, c.path)
      const kind = r && !r.external ? resolver.kindOf(r.id) : undefined
      if (r && kind === 'function' && r.rest.length === 0) {
        targets = [r.id]
        proven = true
      } else if (r && (kind === 'struct' || kind === 'enum') && r.rest.length === 1) {
        targets = resolver.methodsOf(r.id, r.rest[0])
        proven = true
      } else if (r && kind === 'trait' && r.rest.length === 1) {
        targets = resolver.methodsOf(r.id, r.rest[0]) // dispatch is unknown: approximate
      }
    }
    for (const to of targets) add(c.from, to, 'calls', certain(proven && !c.inClosure), c.file, c.line)
  }

  return { links: [...links.values()], externals: [...externals.values()], problems }
}
