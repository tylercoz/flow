import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { sortEntries } from './sortEntries'

const e = (name: string, id = name) => ({ id, name })

describe('sortEntries', () => {
  it('sorts case-insensitively with unnamed entries last, keeping ties in order', () => {
    const input = [e('', 'u1'), e('b'), e('A'), e('a', 'a2'), e('', 'u2')]
    const out = sortEntries(input)
    expect(out.map((x) => x.id)).toEqual(['A', 'a2', 'b', 'u1', 'u2'])
    expect(out).not.toBe(input)
  })

  it('returns a sorted permutation', () => {
    fc.assert(
      fc.property(fc.array(fc.string({ maxLength: 4 })), (names) => {
        const out = sortEntries(names.map((n) => e(n)))
        expect(out.map((x) => x.name).sort()).toEqual([...names].sort())
        const named = out.filter((x) => x.name !== '').map((x) => x.name.toLowerCase())
        expect(named).toEqual([...named].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)))
        const firstEmpty = out.findIndex((x) => x.name === '')
        if (firstEmpty >= 0) expect(out.slice(firstEmpty).every((x) => x.name === '')).toBe(true)
      }),
    )
  })
})
