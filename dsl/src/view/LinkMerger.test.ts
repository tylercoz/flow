import { describe, expect, it } from 'vitest'
import { mergeGroups } from './LinkMerger'
describe('mergeGroups', () => {
  it('returns links that share a target node and handle', () => {
    const merged = mergeGroups([
      { id: 'a', target: 't', targetHandle: 'h' },
      { id: 'b', target: 't', targetHandle: 'h' },
      { id: 'c', target: 't', targetHandle: 'other' },
      { id: 'd', target: 'u', targetHandle: 'h' },
    ])
    expect([...merged].sort()).toEqual(['a', 'b'])
  })
  it('returns nothing for a single link or no links', () => {
    expect(mergeGroups([]).size).toBe(0)
    expect(mergeGroups([{ id: 'a', target: 't', targetHandle: 'h' }]).size).toBe(0)
  })
})
