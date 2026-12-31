import { describe, expect, it } from 'vitest'
import { infoRows } from './infoRows'
import { sample } from './sample'

const labels = infoRows(sample, sample.nodes[0]).map((r) => r.label)

describe('infoRows', () => {
  it('shows nested items and macro rules counts', () => {
    const n = { ...sample.nodes.find((x) => x.id === 'c::a::f')!, data: { nestedItems: 3, macroRules: 2 } }
    const get = (l: string) => infoRows(sample, n).find((r) => r.label === l)!.lines
    expect(get('Nested items')).toEqual(['3 items inside the body are not shown'])
    expect(get('Macro rules')).toEqual(['2 macro_rules! items'])
  })
  it('lists the same rows for every kind, each with at least one line', () => {
    for (const n of sample.nodes) {
      const rows = infoRows(sample, n)
      expect(rows.map((r) => r.label)).toEqual(labels)
      for (const r of rows) expect(r.lines.length).toBeGreaterThan(0)
    }
  })
  it('shows none for empty facts', () => {
    const row = (id: string, label: string) => infoRows(sample, sample.nodes.find((n) => n.id === id)!).find((r) => r.label === label)!.lines
    expect(row('c::a', 'Doc')).toEqual(['none'])
    expect(row('c::a', 'Params')).toEqual(['none'])
    expect(row('std', 'File')).toEqual(['none'])
  })
  it('shows function facts and links in and out', () => {
    const f = infoRows(sample, sample.nodes.find((n) => n.id === 'c::a::f')!)
    const get = (l: string) => f.find((r) => r.label === l)!.lines
    expect(get('Params')).toEqual(['x: u8'])
    expect(get('Returns')).toEqual(['u8'])
    expect(get('May panic')).toEqual(['yes'])
    expect(get('Links out').length).toBe(2)
    expect(get('Links in')).toEqual(['none'])
  })
  it('shows struct fields, enum variants, impl target, consts and trait methods', () => {
    const base = sample.nodes[1]
    const rows = (data: object) => infoRows(sample, { ...base, data })
    const get = (r: ReturnType<typeof rows>, l: string) => r.find((x) => x.label === l)!.lines
    expect(get(rows({ fields: [{ name: 'a', type: 'i32' }] }), 'Fields')).toEqual(['a: i32'])
    expect(get(rows({ variants: [{ name: 'V', fields: [{ name: '0', type: 'u8' }] }] }), 'Variants')).toEqual(['V(0: u8)'])
    expect(get(rows({ target: 'Foo', trait: 'Bar' }), 'Impl trait')).toEqual(['Bar'])
    expect(get(rows({ consts: [{ name: 'N', form: 'const', type: 'u8', line: 4 }] }), 'Consts')).toEqual(['const N: u8 (line 4)'])
    expect(get(rows({ signatures: [{ name: 'run', params: [], returns: 'u8' }] }), 'Trait methods')).toEqual(['run() -> u8'])
  })
})
