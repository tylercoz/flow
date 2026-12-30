import { describe, expect, it } from 'vitest'
import { childrenOf, parentOf } from './factTree'
import { rustProfile } from './rustProfile'
import type { FactList, FactNode } from './types'
import { validateFactList } from './validateFactList'

const node = (id: string, kind: string, parent: string | null): FactNode => ({
  id, kind, name: id, parent, file: 'lib.rs', lines: [1, 2], visibility: 'pub', attrs: [], isTest: false, doc: null, data: {},
})
const good: FactList = {
  language: 'rust', root: 'c',
  nodes: [node('c', 'package', null), node('c::m', 'module', 'c'), node('c::m::S', 'struct', 'c::m'), node('serde', 'external', null)],
  links: [{ from: 'c::m', to: 'serde', kind: 'imports', certainty: 'proven', file: 'lib.rs', line: 1 }],
  problems: [],
}

describe('fact tree', () => {
  it('finds children and parent', () => {
    expect(childrenOf(good, 'c').map((n) => n.id)).toEqual(['c::m'])
    expect(parentOf(good, 'c::m::S')?.id).toBe('c::m')
    expect(parentOf(good, 'c')).toBeUndefined()
  })
})

describe('validateFactList', () => {
  it('accepts a good list', () => expect(validateFactList(good, rustProfile)).toEqual([]))
  it('rejects a backslash in file', () => {
    const bad = { ...good, nodes: [{ ...good.nodes[0], file: 'a\\b.rs' }, ...good.nodes.slice(1)] }
    expect(validateFactList(bad, rustProfile).join()).toContain("must use '/'")
  })
  it('reports each broken rule', () => {
    const bad: FactList = {
      ...good,
      nodes: [...good.nodes, node('c::m', 'module', 'c'), node('x', 'alien', 'c'), node('o', 'function', 'nope'), node('c::m::S::f', 'function', 'c::m::S')],
      links: [{ ...good.links[0], to: 'ghost', kind: 'flies' }],
    }
    const text = validateFactList(bad, rustProfile).join('\n')
    for (const s of ['duplicate id: c::m', 'unknown kind alien', 'parent nope', 'struct c::m::S cannot contain', 'link to ghost', 'unknown link kind flies'])
      expect(text).toContain(s)
  })
})
