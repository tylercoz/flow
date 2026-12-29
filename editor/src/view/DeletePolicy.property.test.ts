// Feature: feature-batch-1, Property 7: Delete confirmation
// **Validates: Requirements 20.1, 20.2**
import fc from 'fast-check'
import { describe, it, expect } from 'vitest'
import type { DeleteTarget } from './DeleteFlow'
import { DeletePolicy } from './DeletePolicy'

type Entry = { target: DeleteTarget; lost: number }

// Unique ids let contentsLostBy be looked up per target. Most targets lose nothing, so the count rule is reachable.
const entriesArb = fc.uniqueArray(
  fc.record({
    target: fc.record({
      kind: fc.constantFrom('link', 'placement', 'shape', 'resource'),
      id: fc.uuid(),
    }),
    lost: fc.oneof({ weight: 4, arbitrary: fc.constant(0) }, { weight: 1, arbitrary: fc.integer({ min: 1, max: 20 }) }),
  }),
  { selector: (e) => e.target.id, maxLength: 12 },
)

describe('Property 7: Delete confirmation', () => {
  it('needsConfirmation matches the reference predicate', () => {
    fc.assert(
      fc.property(entriesArb, (entries: Entry[]) => {
        const lostById = new Map(entries.map((e) => [e.target.id, e.lost]))
        const targets = entries.map((e) => e.target)
        const nodes = targets.filter((t) => t.kind === 'placement' || t.kind === 'shape').length
        const expected =
          targets.some((t) => t.kind === 'resource') || entries.some((e) => e.lost > 0) || nodes >= 5
        expect(DeletePolicy.needsConfirmation(targets, (t) => lostById.get(t.id) ?? 0)).toBe(expected)
      }),
      { numRuns: 200 },
    )
  })
})
