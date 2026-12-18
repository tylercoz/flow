import { describe, expect, it } from 'vitest'
import { frameMemberIds, sizeLookup } from './frameSelection'

describe('frameMemberIds', () => {
  it('includes members of nested frames', () => {
    const members: Record<string, string[]> = { outer: ['inner', 'a'], inner: ['b'] }
    expect(frameMemberIds('outer', (id) => members[id] ?? [])).toEqual(new Set(['inner', 'a', 'b']))
  })
  it('terminates on a cycle and never includes the frame itself', () => {
    const members: Record<string, string[]> = { f: ['g'], g: ['f'] }
    expect(frameMemberIds('f', (id) => members[id] ?? [])).toEqual(new Set(['g']))
  })
})

describe('sizeLookup', () => {
  const nodes = [{ id: 'm', position: { x: 0, y: 0 }, data: {}, measured: { width: 10, height: 20 } }]
  const size = { width: 1, height: 2 }
  it('prefers override, then measured, then stored, then fallback', () => {
    const of = sizeLookup(nodes, (id) => (id === 's' ? size : undefined), () => ({ width: 9, height: 9 }), { id: 'r', size: { width: 5, height: 5 } })
    expect(of('r')).toEqual({ width: 5, height: 5 })
    expect(of('m')).toEqual({ width: 10, height: 20 })
    expect(of('s')).toEqual(size)
    expect(of('x')).toEqual({ width: 9, height: 9 })
  })
})
