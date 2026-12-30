import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { buildId, dedupeIds, implName, sortPaths } from './factIds'

describe('factIds', () => {
  it('builds path ids', () => {
    expect(buildId('flow_core::graph', 'Graph')).toBe('flow_core::graph::Graph')
    expect(implName('Vec < T >')).toBe('<Vec<T>>')
    expect(implName('Graph', 'Display')).toBe('<Graph as Display>')
  })
  it('numbers duplicates in order', () => {
    expect(dedupeIds(['a', 'b', 'a', 'a'])).toEqual(['a', 'b', 'a#2', 'a#3'])
  })
  it('skips a suffix that already exists', () => {
    expect(new Set(dedupeIds(['a', 'a', 'a#2'])).size).toBe(3)
  })
  it('always returns unique ids, keeping first occurrences and length', () => {
    fc.assert(fc.property(fc.array(fc.constantFrom('a', 'b', 'a#2', 'c::d')), (ids) => {
      const out = dedupeIds(ids)
      expect(out).toHaveLength(ids.length)
      expect(new Set(out).size).toBe(out.length)
      ids.forEach((id, i) => { if (ids.indexOf(id) === i && !out.slice(0, i).includes(id)) expect(out[i]).toBe(id) })
    }))
  })
})

describe('sortPaths', () => {
  it('uses / and sorts', () => {
    expect(sortPaths(['b\\c.rs', 'a.rs'])).toEqual(['a.rs', 'b/c.rs'])
  })
})
