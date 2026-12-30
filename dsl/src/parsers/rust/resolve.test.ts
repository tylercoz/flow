import { describe, expect, it } from 'vitest'
import type { FactNode } from '../../facts/types'
import { NameResolver, type ImplDecl, type ScopeNode, type UseDecl } from './resolve'
import { MAX_METHOD_TARGETS, resolveLinks } from './resolveLinks'

const n = (id: string, kind: string, parent: string | null): ScopeNode => ({ id, kind, name: id.split('::').pop() ?? id, parent })
const use = (module: string, path: string, alias: string | null = null, glob = false): UseDecl => ({ module, path: path.split('::'), alias, glob, file: 'f.rs', line: 1 })
const impl = (id: string, module: string, target: string, trait: string | null = null, generics: string[] = []): ImplDecl => ({ id, module, target: [target], trait: trait ? [trait] : null, generics, file: 'f.rs', line: 1 })

// c { a { A, f, inner }, b { uses a::A, glob super::a::* }, Tr, <A>, <A as Tr> }
const nodes: ScopeNode[] = [
  n('c', 'package', null), n('c::a', 'module', 'c'), n('c::a::A', 'struct', 'c::a'), n('c::a::f', 'function', 'c::a'), n('c::b', 'module', 'c'),
  n('c::Tr', 'trait', 'c'), n('c::a::<A>', 'impl', 'c::a'), n('c::a::<A>::new', 'method', 'c::a::<A>'), n('c::a::<A as super::Tr>', 'impl', 'c::a'), n('c::a::<A as super::Tr>::new', 'method', 'c::a::<A as super::Tr>'),
]

describe('NameResolver', () => {
  it('resolves crate, self and super paths', () => {
    const r = new NameResolver(nodes, [], [])
    expect(r.resolvePath('c::b', ['crate', 'a', 'f'])).toEqual({ id: 'c::a::f', external: false, rest: [] })
    expect(r.resolvePath('c::a', ['self', 'f'])?.id).toBe('c::a::f')
    expect(r.resolvePath('c::b', ['super', 'a', 'A'])?.id).toBe('c::a::A')
    expect(r.resolvePath('c', ['super'])).toBeNull()
  })

  it('does not see an item of another module without a use', () => {
    const r = new NameResolver(nodes, [], [])
    expect(r.resolvePath('c::b', ['A'])).toBeNull()
    expect(r.resolvePath('c', ['a', 'A'])?.id).toBe('c::a::A')
  })

  it('follows use bindings, aliases and re-exports', () => {
    const r = new NameResolver(nodes, [use('c::b', 'crate::a::A', 'Renamed'), use('c', 'a::f', 'g')], [])
    expect(r.resolvePath('c::b', ['Renamed'])?.id).toBe('c::a::A')
    expect(r.resolvePath('c::b', ['A'])).toBeNull()
    expect(r.resolvePath('c', ['g'])?.id).toBe('c::a::f')
  })

  it('finds names through a glob import', () => {
    const r = new NameResolver(nodes, [use('c::b', 'super::a', null, true)], [])
    expect(r.resolvePath('c::b', ['f'])?.id).toBe('c::a::f')
  })

  it('returns the rest of a path after a type', () => {
    const r = new NameResolver(nodes, [], [])
    expect(r.resolvePath('c', ['a', 'A', 'new'])).toEqual({ id: 'c::a::A', external: false, rest: ['new'] })
  })

  it('treats an unknown first segment of a use path as an external crate, but not of a type path', () => {
    const r = new NameResolver(nodes, [use('c', 'std::fmt')], [])
    expect(r.resolvePath('c', ['std', 'collections', 'HashMap'], 'use')).toEqual({ id: 'std', external: true, rest: ['collections', 'HashMap'] })
    expect(r.resolvePath('c', ['fmt', 'Display'])).toEqual({ id: 'std', external: true, rest: ['fmt', 'Display'] })
    expect(r.resolvePath('c', ['Missing'])).toBeNull()
  })

  it('does not loop on a use that names itself', () => {
    const r = new NameResolver(nodes, [use('c::b', 'x::x'), use('c::b', 'y', 'x')], [])
    expect(r.resolvePath('c::b', ['x'])).toBeTruthy()
  })

  it('starts 2015 use paths at the crate root', () => {
    expect(new NameResolver(nodes, [], [], '2015').resolvePath('c::b', ['a', 'f'], 'use')?.id).toBe('c::a::f')
    expect(new NameResolver(nodes, [], [], '2021').resolvePath('c::b', ['a', 'f'], 'use')).toEqual({ id: 'a', external: true, rest: ['f'] })
  })

  it('maps impls to their type and trait, and skips a type parameter', () => {
    const impls = [impl('c::a::<A>', 'c::a', 'A'), impl('c::a::<A as super::Tr>', 'c::a', 'A', 'Tr'), impl('c::<T>', 'c', 'T', 'Tr', ['T'])]
    const r = new NameResolver([...nodes, n('c::<T>', 'impl', 'c')], [use('c::a', 'crate::Tr')], impls)
    expect(r.typeOfImpl('c::a::<A>')).toBe('c::a::A')
    expect(r.traitOfImpl('c::a::<A as super::Tr>')).toBe('c::Tr')
    expect(r.typeOfImpl('c::<T>')).toBeNull()
    expect(r.methodsOf('c::a::A', 'new')).toEqual(['c::a::<A>::new', 'c::a::<A as super::Tr>::new'])
    expect(r.methodsOf('c::Tr', 'new')).toEqual(['c::a::<A as super::Tr>::new'])
  })
})

describe('resolveLinks', () => {
  const root: FactNode = { id: 'c', kind: 'package', name: 'c', parent: null, file: 'lib.rs', lines: [1, 1], visibility: 'pub', attrs: [], isTest: false, doc: null, data: {} }
  const fact = (s: ScopeNode): FactNode => ({ ...root, ...s, file: 'lib.rs' })
  const call = (method: string) => ({ from: 'c::a::f', module: 'c::a', impl: null, generics: [], path: null, method, inClosure: false, file: 'lib.rs', line: 3 })

  it('marks a path call to a function proven, also inside a closure', () => {
    const refs = { uses: [], impls: [], types: [], calls: [{ ...call('x'), method: null, path: ['f'] }, { ...call('x'), from: 'c::a::<A>::new', method: null, path: ['f'], inClosure: true }] }
    const out = resolveLinks(nodes.map(fact), refs)
    expect(out.links.map((l) => [l.from, l.certainty])).toEqual([['c::a::f', 'proven'], ['c::a::<A>::new', 'proven']])
  })

  it('caps method-call targets and notes it', () => {
    const many = Array.from({ length: MAX_METHOD_TARGETS + 2 }, (_, i) => [n(`c::<S${i}>`, 'impl', 'c'), n(`c::<S${i}>::go`, 'method', `c::<S${i}>`)]).flat()
    const out = resolveLinks([...nodes, ...many].map(fact), { uses: [], impls: [], types: [], calls: [call('go')] })
    expect(out.links).toHaveLength(MAX_METHOD_TARGETS)
    expect(out.links.every((l) => l.certainty === 'approximate')).toBe(true)
    expect(out.problems).toHaveLength(0)
    expect(out.notes).toHaveLength(1) // informational, outside the problem list
    expect(out.notes[0].message).toContain(String(MAX_METHOD_TARGETS + 2))
  })

  it('links a common std method name to nothing when the receiver is unknown', () => {
    expect(resolveLinks(nodes.map(fact), { uses: [], impls: [], types: [], calls: [call('clone')] }).links).toEqual([])
  })
})
