// Feature: feature-batch-1, Property 1: Catalog order
// **Validates: Requirements 1.1**
import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { sortEntries } from './sortEntries'

// Small alphabet so names that differ only by case, unicode and '' collide often.
const name = fc.oneof(
  fc.constant(''),
  fc.stringMatching(/^[aAbBzZéÉßñÑ字 0-9]{0,4}$/),
  fc.string({ unit: 'grapheme', maxLength: 4 }),
)
const entries = fc
  .array(name, { maxLength: 30 })
  .map((names) => names.map((n, id) => ({ id, name: n })))

describe('Property 1: Catalog order', () => {
  it('returns a permutation sorted case-insensitively with empty names last', () => {
    fc.assert(
      fc.property(entries, (list) => {
        const input = [...list]
        const out = sortEntries(list)

        // Input untouched, and the result is a permutation of it.
        expect(list).toEqual(input)
        expect(out.map((e) => e.id).sort((a, b) => a - b)).toEqual(list.map((e) => e.id))

        for (let i = 1; i < out.length; i++) {
          const [a, b] = [out[i - 1], out[i]]
          if (a.name === '') expect(b.name).toBe('')
          else if (b.name !== '') expect(a.name.toLowerCase() <= b.name.toLowerCase()).toBe(true)
          // Ties keep input order.
          if (a.name.toLowerCase() === b.name.toLowerCase()) expect(a.id).toBeLessThan(b.id)
        }
      }),
      { numRuns: 200 },
    )
  })
})
