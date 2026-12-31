import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { Certainty, FactLink, FactList, FactNode } from '../facts/types'
import { mergeCompilerFacts } from './mergeCompilerFacts'
import { cargoVersion, parseSidecar, sidecarMismatch, type Sidecar } from './sidecar'

const node = (id: string): FactNode => ({ id, kind: 'function', name: id, parent: 'c', file: 'src/lib.rs', lines: [1, 1], visibility: 'pub', attrs: [], isTest: false, doc: null, data: {} })
const IDS = ['c::a', 'c::b', 'c::c', 'c::d']
const link = (from: string, to: string, certainty: Certainty, line: number): FactLink => ({ from, to, kind: 'calls', certainty, file: 'src/lib.rs', line })
const list = (links: FactLink[]): FactList => ({ language: 'rust', root: 'c', nodes: IDS.map(node), links, problems: [] })
const sidecar = (calls: [string, string, number][], opaque: number[] = [], extraIds: string[] = []): Sidecar => {
  const ids = [...IDS, ...extraIds]
  return { format: 1, tool: { rustAnalyzer: 'x', rustc: 'y' }, crate: { name: 'c', version: null }, ids, files: ['src/lib.rs'], calls: calls.map(([f, t, line]) => [ids.indexOf(f), ids.indexOf(t), 0, line]), opaque: opaque.map((line) => [0, line]) }
}

describe('mergeCompilerFacts', () => {
  it('adds a resolved call as a proven link marked scip', () => {
    const r = mergeCompilerFacts(list([]), sidecar([['c::a', 'c::b', 5]]))
    expect(r.list.links).toEqual([{ ...link('c::a', 'c::b', 'proven', 5), source: 'scip' }])
    expect(r.stats).toEqual({ added: 1, upgraded: 0, dropped: 0, unknown: 0 })
  })

  it('upgrades an approximate link the compiler confirms', () => {
    const r = mergeCompilerFacts(list([link('c::a', 'c::b', 'approximate', 5)]), sidecar([['c::a', 'c::b', 5]]))
    expect(r.list.links).toEqual([{ ...link('c::a', 'c::b', 'proven', 5), source: 'scip' }])
    expect(r.stats).toMatchObject({ added: 0, upgraded: 1 })
  })

  it('drops an approximate link the compiler contradicts, by another node or by a non-node target', () => {
    const r = mergeCompilerFacts(list([link('c::a', 'c::b', 'approximate', 5), link('c::a', 'c::b', 'approximate', 9)]), sidecar([['c::a', 'c::c', 5]], [9]))
    expect(r.list.links.map((l) => l.to)).toEqual(['c::c'])
    expect(r.stats).toMatchObject({ added: 1, dropped: 2 })
  })

  it('keeps links on lines the compiler says nothing about, and keeps proven links', () => {
    const links = [link('c::a', 'c::b', 'approximate', 7), link('c::a', 'c::b', 'proven', 5)]
    const r = mergeCompilerFacts(list(links), sidecar([['c::a', 'c::c', 5]]))
    expect(r.list.links.slice(0, 2)).toEqual(links)
  })

  it('ignores and counts unknown ids', () => {
    const r = mergeCompilerFacts(list([]), sidecar([['c::a', 'c::gone', 5], ['c::a', 'c::b', 6]], [], ['c::gone']))
    expect(r.stats).toMatchObject({ added: 1, unknown: 1 })
  })

  it('leaves other link kinds alone', () => {
    const uses: FactLink = { from: 'c::a', to: 'c::b', kind: 'uses type', certainty: 'proven', file: 'src/lib.rs', line: 5 }
    expect(mergeCompilerFacts(list([uses]), sidecar([['c::a', 'c::b', 5]])).list.links[0]).toBe(uses)
  })

  it('merging twice equals once, and nodes never change', () => {
    const arb = fc.record({
      links: fc.array(fc.record({ from: fc.constantFrom(...IDS), to: fc.constantFrom(...IDS), certainty: fc.constantFrom<Certainty>('proven', 'approximate'), line: fc.integer({ min: 1, max: 6 }) }), { maxLength: 12 }),
      calls: fc.array(fc.tuple(fc.constantFrom(...IDS), fc.constantFrom(...IDS), fc.integer({ min: 1, max: 6 })), { maxLength: 12 }),
      opaque: fc.array(fc.integer({ min: 1, max: 6 }), { maxLength: 3 }),
    })
    fc.assert(fc.property(arb, (a) => {
      const base = list(a.links.map((l) => link(l.from, l.to, l.certainty, l.line)))
      const sc = sidecar(a.calls, a.opaque)
      const once = mergeCompilerFacts(base, sc)
      const twice = mergeCompilerFacts(once.list, sc)
      expect(twice.list).toEqual(once.list)
      expect(twice.stats).toMatchObject({ added: 0, upgraded: 0, dropped: 0 })
      expect(once.list.nodes).toBe(base.nodes)
    }))
  })
})

describe('sidecar file', () => {
  const ok = JSON.stringify(sidecar([['c::a', 'c::b', 5]]))
  it('parses a good file and refuses bad ones', () => {
    expect(typeof parseSidecar(ok)).toBe('object')
    expect(parseSidecar('nope')).toMatch(/Not a JSON/)
    expect(parseSidecar(ok.replace('"format":1', '"format":2'))).toMatch(/format 2/)
    expect(parseSidecar(ok.replace('[0,1,0,5]', '[0,99,0,5]'))).toMatch(/malformed/)
  })
  it('checks crate name and version', () => {
    const s = { ...sidecar([]), crate: { name: 'c', version: '1.0.0' } }
    expect(sidecarMismatch(s, 'c', '1.0.0')).toBeNull()
    expect(sidecarMismatch(s, 'c', null)).toBeNull()
    expect(sidecarMismatch(s, 'd', null)).toMatch(/not d/)
    expect(sidecarMismatch(s, 'c', '2.0.0')).toMatch(/1\.0\.0.*2\.0\.0/)
  })
  it('reads the package version', () => {
    expect(cargoVersion('[package]\nname = "x"\nversion = "0.3.1"\n[dependencies]\nversion = "9"')).toBe('0.3.1')
    expect(cargoVersion('[package]\nname = "x"\nversion.workspace = true\n')).toBeNull()
    expect(cargoVersion(undefined)).toBeNull()
  })
})
