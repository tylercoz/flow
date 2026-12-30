import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { rustProfile } from '../facts/rustProfile'
import type { Certainty, FactLink, FactList, FactNode, Visibility } from '../facts/types'
import { validateFactList } from '../facts/validateFactList'
import { applyHiding, applyHidingWithInfo, DEFAULT_HIDE_SETTINGS, type HideSettings } from './applyHiding'

function node(id: string, kind: string, parent: string | null, extra: Partial<FactNode> = {}): FactNode {
  return { id, kind, name: id, parent, file: parent === null && kind === 'external' ? '' : 'src/lib.rs', lines: [1, 2], visibility: 'pub', attrs: [], isTest: false, doc: null, data: {}, ...extra }
}
function link(from: string, to: string, kind = 'calls', certainty: Certainty = 'proven'): FactLink {
  return { from, to, kind, certainty, file: 'src/lib.rs', line: 1 }
}
const total = (links: readonly FactLink[]) => links.reduce((s, l) => s + (l.count ?? 1), 0)
const settings = (over: Partial<HideSettings>): HideSettings => ({ ...DEFAULT_HIDE_SETTINGS, ...over })
const ids = (l: FactList) => l.nodes.map((n) => n.id)

// root > a (module) > [f, g (private), t (test module)] ; root > b (module) > h ; root > ext
const sample: FactList = {
  language: 'rust',
  root: 'c',
  nodes: [
    node('c', 'package', null),
    node('c::a', 'module', 'c'),
    node('c::a::f', 'function', 'c::a'),
    node('c::a::g', 'function', 'c::a', { visibility: 'private' }),
    node('c::a::t', 'module', 'c::a', { isTest: true }),
    node('c::a::t::x', 'function', 'c::a::t', { isTest: true }),
    node('c::b', 'module', 'c'),
    node('c::b::h', 'function', 'c::b'),
    node('std', 'external', null),
  ],
  links: [
    link('c::a::f', 'c::b::h'),
    link('c::a::g', 'c::b::h'),
    link('c::b::h', 'c::a::g'),
    link('c::a::f', 'std', 'imports'),
    link('c::a::t::x', 'c::a::f'),
    link('c::a::f', 'c::b::h', 'calls', 'approximate'),
  ],
  problems: [],
}

describe('applyHiding on a hand-built list', () => {
  it('default settings hide tests and approximate links, and stay valid', () => {
    const out = applyHiding(sample, DEFAULT_HIDE_SETTINGS, rustProfile)
    expect(ids(out)).not.toContain('c::a::t')
    expect(ids(out)).toContain('c::a::g')
    expect(out.links).toHaveLength(5) // the test node's link moves to its module
    expect(out.links.some((l) => l.certainty === 'approximate')).toBe(false)
    expect(validateFactList(out, rustProfile)).toEqual([])
  })

  it('collapse moves links to the node and merges them with a count', () => {
    const out = applyHiding(sample, settings({ collapsed: ['c::a'] }), rustProfile)
    expect(ids(out)).toEqual(['c', 'c::a', 'c::b', 'c::b::h', 'std'])
    const calls = out.links.find((l) => l.from === 'c::a' && l.to === 'c::b::h')
    expect(calls?.count).toBe(2)
    expect(out.links.find((l) => l.from === 'c::b::h' && l.to === 'c::a')?.count).toBeUndefined()
  })

  it('drops a link whose ends fold into the same node', () => {
    const out = applyHiding(sample, settings({ collapsed: ['c::a'], hideTests: false }), rustProfile)
    expect(out.links.some((l) => l.from === l.to)).toBe(false)
  })

  it('merged certainty is approximate only when all merged links are', () => {
    const list: FactList = {
      ...sample,
      links: [link('c::a::f', 'c::b::h', 'calls', 'approximate'), link('c::a::g', 'c::b::h', 'calls', 'approximate'), link('c::a::f', 'c::b', 'calls', 'approximate'), link('c::a::g', 'c::b', 'calls')],
    }
    const out = applyHiding(list, settings({ collapsed: ['c::a'], hideApproximate: false }), rustProfile)
    expect(out.links.find((l) => l.to === 'c::b::h')).toMatchObject({ certainty: 'approximate', count: 2 })
    expect(out.links.find((l) => l.to === 'c::b')).toMatchObject({ certainty: 'proven', count: 2 })
  })

  it('hide private drops private nodes, except one a shown link points at', () => {
    const out = applyHiding(sample, settings({ hidePrivate: true }), rustProfile)
    expect(ids(out)).toContain('c::a::g') // c::b::h links to it
    const noPointer = { ...sample, links: [link('c::a::g', 'c::b::h')] }
    const out2 = applyHiding(noPointer, settings({ hidePrivate: true }), rustProfile)
    expect(ids(out2)).not.toContain('c::a::g')
    expect(out2.links[0]).toMatchObject({ from: 'c::a', to: 'c::b::h' })
  })

  it('hide private keeps a private module whose public item is re-exported, and drops the others', () => {
    const list: FactList = {
      ...sample,
      nodes: [
        ...sample.nodes,
        node('c::pm', 'module', 'c', { visibility: 'private' }),
        node('c::pm::s', 'struct', 'c::pm'), // pub, re-exported by the crate
        node('c::pm::inner', 'module', 'c::pm', { visibility: 'private' }),
        node('c::pm::inner::t', 'struct', 'c::pm::inner'),
        node('c::qm', 'module', 'c', { visibility: 'private' }),
        node('c::qm::p', 'function', 'c::qm', { visibility: 'private' }),
      ],
      links: [link('c', 'c::pm::s', 'imports')],
    }
    const out = applyHiding(list, settings({ hidePrivate: true }), rustProfile)
    expect(ids(out)).toContain('c::pm')
    expect(ids(out)).toContain('c::pm::s')
    // A pub item in a private module is out of reach unless re-exported (pub use), so it is not public API.
    expect(ids(out)).not.toContain('c::pm::inner')
    expect(ids(out)).not.toContain('c::qm')
    expect(validateFactList(out, rustProfile)).toEqual([])
  })

  it('hide private does not keep a module for a re-exported item that another rule hides', () => {
    const list: FactList = { ...sample, nodes: [...sample.nodes, node('c::pm', 'module', 'c', { visibility: 'private' }), node('c::pm::s', 'struct', 'c::pm', { isTest: true })], links: [link('c', 'c::pm::s', 'imports')] }
    expect(ids(applyHiding(list, settings({ hidePrivate: true }), rustProfile))).not.toContain('c::pm')
  })

  // root > m (pub) > [priv (private module) > [S (pub struct)], other (private module) > [T (pub struct)]]
  // m re-exports S (`pub use priv::S`): an imports link from m to S.
  const reexport: FactList = {
    ...sample,
    root: 'c',
    nodes: [
      node('c', 'package', null),
      node('c::m', 'module', 'c'),
      node('c::m::priv', 'module', 'c::m', { visibility: 'private' }),
      node('c::m::priv::S', 'struct', 'c::m::priv'),
      node('c::m::other', 'module', 'c::m', { visibility: 'private' }),
      node('c::m::other::T', 'struct', 'c::m::other'),
    ],
    links: [link('c::m', 'c::m::priv::S', 'imports')],
  }

  it('hide private keeps a private module that a public node re-exports an item from', () => {
    const out = applyHiding(reexport, settings({ hidePrivate: true }), rustProfile)
    expect(ids(out)).toEqual(['c', 'c::m', 'c::m::priv', 'c::m::priv::S'])
  })

  it('a re-export from a private node does not keep the module', () => {
    const list = { ...reexport, nodes: reexport.nodes.map((n) => (n.id === 'c::m' ? { ...n, visibility: 'private' as const } : n)) }
    const out = applyHiding(list, settings({ hidePrivate: true }), rustProfile)
    expect(ids(out)).toEqual(['c'])
  })

  const crateVisible: FactList = {
    ...reexport,
    nodes: [
      node('c', 'package', null),
      node('c::m', 'module', 'c'),
      node('c::m::a', 'module', 'c::m', { visibility: 'private' }),
      node('c::m::a::X', 'struct', 'c::m::a', { visibility: 'pub(crate)' }),
      node('c::m::b', 'module', 'c::m', { visibility: 'private' }),
      node('c::m::b::Y', 'struct', 'c::m::b', { visibility: 'pub(super)' }),
      node('c::m::c', 'module', 'c::m', { visibility: 'private' }),
      node('c::m::c::Z', 'struct', 'c::m::c', { visibility: 'pub(in path)' }),
      node('c::m::d', 'module', 'c::m', { visibility: 'private' }),
      node('c::m::d::W', 'struct', 'c::m::d', { visibility: 'private' }),
    ],
    links: [],
  }

  it('crate-visible items count as private unless showCrateVisible is on; pub(in) never does', () => {
    const off = applyHiding(crateVisible, settings({ hidePrivate: true }), rustProfile)
    expect(ids(off)).toEqual(['c', 'c::m'])
    expect(DEFAULT_HIDE_SETTINGS.showCrateVisible).toBe(false)
  })

  it('showCrateVisible keeps private modules that hold pub(crate) or pub(super) items', () => {
    const on = applyHiding(crateVisible, settings({ hidePrivate: true, showCrateVisible: true }), rustProfile)
    expect(ids(on)).toEqual(['c', 'c::m', 'c::m::a', 'c::m::a::X', 'c::m::b', 'c::m::b::Y'])
  })

  it('pub(in path) is non-private, so a private module holding one is kept only by a re-export', () => {
    const withUse = { ...crateVisible, links: [link('c::m', 'c::m::c::Z', 'imports')] }
    const out = applyHiding(withUse, settings({ hidePrivate: true }), rustProfile)
    expect(ids(out)).toEqual(['c', 'c::m', 'c::m::c', 'c::m::c::Z'])
  })

  it('kinds hides a kind and its subtree', () => {
    const out = applyHiding(sample, settings({ kinds: ['package', 'module', 'external'] }), rustProfile)
    expect(ids(out)).toEqual(['c', 'c::a', 'c::b', 'std'])
    expect(out.links.find((l) => l.kind === 'imports')).toMatchObject({ from: 'c::a', to: 'std' })
  })

  it('depth limits levels below the opened node and drops nodes outside it', () => {
    const out = applyHiding(sample, settings({ opened: 'c::a', depth: 1, hideTests: false }), rustProfile)
    expect(ids(out)).toEqual(['c', 'c::a', 'c::a::f', 'c::a::g', 'c::a::t', 'std'])
    expect(applyHiding(sample, settings({ depth: 0, opened: 'c' }), rustProfile).nodes.map((n) => n.id)).toEqual(['c', 'std'])
  })

  it('neighbours keeps the node, its linked nodes and their ancestors', () => {
    const out = applyHiding(sample, settings({ focus: { id: 'c::b::h', n: 1 } }), rustProfile)
    expect(ids(out)).toEqual(['c', 'c::a', 'c::a::f', 'c::a::g', 'c::b', 'c::b::h'])
    expect(validateFactList(out, rustProfile)).toEqual([])
    const zero = applyHiding(sample, settings({ focus: { id: 'c::b::h', n: 0 } }), rustProfile)
    expect(ids(zero)).toEqual(['c', 'c::b', 'c::b::h'])
  })
})

// Random valid lists: modules hold modules, structs and functions; links go between any two nodes.
const kindsOfChild = ['module', 'struct', 'function'] as const
const listArb: fc.Arbitrary<FactList> = fc
  .record({
    shape: fc.array(fc.record({ parent: fc.nat(), kind: fc.constantFrom(...kindsOfChild), vis: fc.constantFrom<Visibility>('pub', 'private', 'pub(crate)', 'pub(super)', 'pub(in path)'), test: fc.boolean() }), { maxLength: 12 }),
    externals: fc.nat(2),
    links: fc.array(fc.record({ a: fc.nat(), b: fc.nat(), kind: fc.constantFrom(...rustProfile.linkKinds), approx: fc.boolean() }), { maxLength: 25 }),
  })
  .map(({ shape, externals, links }) => {
    const nodes: FactNode[] = [node('r', 'package', null)]
    const modules = ['r']
    shape.forEach((s, i) => {
      const parent = modules[s.parent % modules.length]
      const id = `${parent}::n${i}`
      const parentNode = nodes.find((n) => n.id === parent)!
      nodes.push(node(id, s.kind, parent, { visibility: s.vis, isTest: s.test || parentNode.isTest }))
      if (s.kind === 'module') modules.push(id)
    })
    for (let i = 0; i < externals; i++) nodes.push(node(`ext${i}`, 'external', null))
    const out = links.map((l) => link(nodes[l.a % nodes.length].id, nodes[l.b % nodes.length].id, l.kind, l.approx ? 'approximate' : 'proven'))
    return { language: 'rust', root: 'r', nodes, links: out, problems: [] }
  })

const pairArb: fc.Arbitrary<{ list: FactList; s: HideSettings }> = listArb.chain((list) => {
  const pick = fc.constantFrom(...list.nodes.map((n) => n.id))
  return fc.record({
    showCrateVisible: fc.boolean(),
    kinds: fc.option(fc.subarray(['package', 'module', 'struct', 'function', 'external']), { nil: null }),
    opened: fc.option(pick, { nil: null }),
    depth: fc.option(fc.nat(3), { nil: null }),
    hidePrivate: fc.boolean(),
    hideTests: fc.boolean(),
    collapsed: fc.subarray(list.nodes.map((n) => n.id)),
    focus: fc.option(fc.record({ id: pick, n: fc.nat(3) }), { nil: null }),
    hideApproximate: fc.boolean(),
  }).map((s) => ({ list, s }))
})

describe('applyHiding properties', () => {
  it('never changes the input and returns a valid list with links on output nodes', () => {
    fc.assert(fc.property(pairArb, ({ list, s }) => {
      const before = JSON.stringify(list)
      const out = applyHiding(list, s, rustProfile)
      expect(JSON.stringify(list)).toBe(before)
      expect(validateFactList(out, rustProfile)).toEqual([])
      const present = new Set(ids(out))
      expect(out.links.every((l) => present.has(l.from) && present.has(l.to) && l.from !== l.to)).toBe(true)
      expect(total(out.links)).toBeLessThanOrEqual(list.links.length)
    }))
  })

  it('conserves the link count when nothing is hidden', () => {
    fc.assert(fc.property(listArb, (list) => {
      const out = applyHiding(list, settings({ hideTests: false, hideApproximate: false }), rustProfile)
      expect(ids(out)).toEqual(ids(list))
      const selfLinks = list.links.filter((l) => l.from === l.to).length
      expect(total(out.links) + selfLinks).toBe(list.links.length)
    }))
  })

  it('shows nothing deeper than depth below the opened node, and nothing under a collapsed node', () => {
    fc.assert(fc.property(pairArb, ({ list, s }) => {
      const out = applyHiding(list, s, rustProfile)
      const byId = new Map(list.nodes.map((n) => [n.id, n]))
      const collapsed = new Set(s.collapsed)
      for (const n of out.nodes) {
        if (n.parent !== null) expect(collapsed.has(n.parent)).toBe(false)
        if (s.opened !== null && s.depth !== null && byId.has(s.opened)) {
          const steps = n.id.startsWith(s.opened + '::') ? n.id.split('::').length - s.opened.split('::').length : 0
          expect(steps).toBeLessThanOrEqual(s.depth)
        }
      }
    }))
  })

  it('hide private shows a private node only for a shown child or a link to it', () => {
    fc.assert(fc.property(pairArb, ({ list, s }) => {
      const out = applyHiding(list, { ...s, hidePrivate: true, focus: null, depth: null, collapsed: [] }, rustProfile)
      const targets = new Set(list.links.map((l) => l.to))
      for (const n of out.nodes) {
        if (n.id === list.root || n.visibility !== 'private' || (s.opened ?? '').startsWith(n.id)) continue // the opened module and its ancestors stay
        expect(out.nodes.some((c) => c.parent === n.id) || targets.has(n.id)).toBe(true)
      }
    }))
  })

  // Idempotence holds only for rules that read a node's own facts. Focus, depth and collapse drop
  // nodes and links that the Hide-private keep rules read (a link into a kept private node, an item
  // that keeps its module), so a second pass over their output can hide more. That is the property
  // being wrong, not the code: the app always applies the settings to the full list, never twice.
  // Example fast-check found with a focus: a private node kept by a link from a node outside the
  // focus ball loses that link in the output, so the second pass hides it.
  it('applying twice equals applying once, without focus, depth or collapse', () => {
    fc.assert(fc.property(pairArb, ({ list, s }) => {
      const t = { ...s, focus: null, depth: null, collapsed: [] }
      const once = applyHiding(list, t, rustProfile)
      expect(applyHiding(once, t, rustProfile)).toEqual(once)
    }), { numRuns: 5000 })
  })

  it('a focus only removes nodes and links from the unfocused result', () => {
    fc.assert(fc.property(pairArb, ({ list, s }) => {
      const full = applyHiding(list, { ...s, focus: null }, rustProfile)
      const focused = applyHiding(list, s, rustProfile)
      const nodes = new Set(ids(full))
      expect(ids(focused).every((id) => nodes.has(id))).toBe(true)
      const key = (l: FactLink) => `${l.from}>${l.to}>${l.kind}`
      const links = new Set(full.links.map(key))
      expect(focused.links.every((l) => links.has(key(l)))).toBe(true)
    }), { numRuns: 5000 })
  })
})

describe('hiddenCounts', () => {
  const list: FactList = {
    language: 'rust',
    root: 'c',
    nodes: [node('c', 'package', null), node('c::a', 'module', 'c'), node('c::a::f', 'function', 'c::a'), node('c::a::g', 'function', 'c::a', { visibility: 'private' })],
    links: [],
    problems: [],
  }
  it('counts children hidden by the private rule per container', () => {
    const r = applyHidingWithInfo(list, settings({ hidePrivate: true }), rustProfile)
    expect(r.hiddenCounts).toEqual({ 'c::a': 1 })
    expect(r.list).toEqual(applyHiding(list, settings({ hidePrivate: true }), rustProfile))
    expect(applyHidingWithInfo(list, settings({}), rustProfile).hiddenCounts).toEqual({})
  })
})

describe('impls take the visibility of what they implement', () => {
  const m = 'c::m'
  const list: FactList = {
    language: 'rust',
    root: 'c',
    nodes: [
      node('c', 'package', null),
      node(m, 'module', 'c'),
      node('c::m::Pub', 'struct', m),
      node('c::m::Priv', 'struct', m, { visibility: 'private' }),
      node('c::m::T', 'trait', m),
      node('c::m::PT', 'trait', m, { visibility: 'private' }),
      node('c::m::<Pub>', 'impl', m, { visibility: 'private' }),
      node('c::m::<Pub>::a', 'method', 'c::m::<Pub>'),
      node('c::m::<Pub>::b', 'method', 'c::m::<Pub>', { visibility: 'private' }),
      node('c::m::<Priv>', 'impl', m, { visibility: 'private' }),
      node('c::m::<Priv>::a', 'method', 'c::m::<Priv>'),
      node('c::m::<Priv as T>', 'impl', m, { visibility: 'private' }),
      node('c::m::<Priv as T>::a', 'method', 'c::m::<Priv as T>'),
      node('c::m::<Pub as PT>', 'impl', m, { visibility: 'private' }),
      node('c::m::<Pub as PT>::a', 'method', 'c::m::<Pub as PT>'),
    ],
    links: [
      link('c::m::<Pub>', 'c::m::Pub', 'implements'),
      link('c::m::<Priv>', 'c::m::Priv', 'implements'),
      link('c::m::<Priv as T>', 'c::m::T', 'implements'),
      link('c::m::<Priv as T>', 'c::m::Priv', 'implements'),
      link('c::m::<Pub as PT>', 'c::m::PT', 'implements'),
      link('c::m::<Pub as PT>', 'c::m::Pub', 'implements'),
    ],
    problems: [],
  }
  it('keeps public impls and methods, hides private ones', () => {
    const r = applyHidingWithInfo(list, settings({ hidePrivate: true }), rustProfile)
    expect(ids(r.list).filter((i) => i.includes('<')).sort()).toEqual(['c::m::<Pub>', 'c::m::<Pub>::a', 'c::m::<Priv as T>', 'c::m::<Priv as T>::a'].sort())
    expect(r.hiddenCounts[m]).toBe(3) // PT, <Priv>, <Pub as PT>; Priv stays: a public impl links to it
  })
})

describe('an opened module', () => {
  it('stays open under Hide private even when it is private itself', () => {
    const list: FactList = {
      language: 'rust',
      root: 'c',
      nodes: [node('c', 'package', null), node('c::m', 'module', 'c', { visibility: 'private' }), node('c::m::f', 'function', 'c::m'), node('c::m::g', 'function', 'c::m', { visibility: 'private' })],
      links: [],
      problems: [],
    }
    const r = applyHidingWithInfo(list, settings({ hidePrivate: true, opened: 'c::m' }), rustProfile)
    expect(ids(r.list)).toEqual(['c', 'c::m', 'c::m::f'])
    expect(r.hiddenCounts['c::m']).toBe(1)
  })
})
