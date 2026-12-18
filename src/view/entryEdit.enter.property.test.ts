// Feature: feature-batch-1, Property 3: Enter inserts an entry
import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import type { NewConfigEntry } from '../domain/ConfigEntry'
import { nextAfterEnter } from './entryEdit'

const entryArb: fc.Arbitrary<NewConfigEntry> = fc.record(
  {
    id: fc.uuid(),
    key: fc.oneof(fc.constant(''), fc.string({ maxLength: 8 })),
    typeIds: fc.array(fc.uuid(), { maxLength: 3 }),
    note: fc.string({ maxLength: 8 }),
    section: fc.string({ maxLength: 5 }),
    nullable: fc.boolean(),
  },
  { requiredKeys: ['key', 'typeIds', 'note'] },
)

const inputArb = fc
  .array(entryArb, { minLength: 1, maxLength: 8 })
  .chain((entries) => fc.record({ entries: fc.constant(entries), index: fc.nat({ max: entries.length - 1 }) }))

describe('Property 3: Enter inserts an entry', () => {
  /** **Validates: Requirements 4.1** */
  it('inserts one empty entry after the index, or leaves a last empty-key row unchanged', () => {
    fc.assert(
      fc.property(inputArb, ({ entries, index }) => {
        const snapshot = structuredClone(entries)
        const result = nextAfterEnter(entries, index)
        expect(entries).toEqual(snapshot)
        if (index === entries.length - 1 && entries[index].key === '') {
          expect(result.entries).toEqual(snapshot)
          expect(result.focusIndex).toBe(index)
        } else {
          expect(result.entries).toHaveLength(entries.length + 1)
          expect(result.entries[index + 1]).toEqual({ key: '', typeIds: [], note: '' })
          expect(result.entries.slice(0, index + 1)).toEqual(snapshot.slice(0, index + 1))
          expect(result.entries.slice(index + 2)).toEqual(snapshot.slice(index + 1))
          expect(result.focusIndex).toBe(index + 1)
        }
      }),
      { numRuns: 100 },
    )
  })
})
