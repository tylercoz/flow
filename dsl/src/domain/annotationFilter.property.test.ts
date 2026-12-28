import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ANNOTATION_KINDS, ANNOTATION_STATUSES, type AnnotationFilter } from './Annotation'
import { AnnotationStore } from './AnnotationStore'

// Feature: feature-batch-1, Property 17: Annotation filter
// **Validates: Requirements 33.2**
describe('annotation filter properties', () => {
  const specArb = fc.record({
    kind: fc.constantFrom(...ANNOTATION_KINDS),
    text: fc.string(),
    status: fc.constantFrom(...ANNOTATION_STATUSES),
    targetId: fc.string({ minLength: 1 }),
    targetKind: fc.constantFrom('resource' as const, 'placement' as const),
  })
  const filterArb: fc.Arbitrary<AnnotationFilter> = fc.record(
    {
      kind: fc.constantFrom(...ANNOTATION_KINDS),
      status: fc.constantFrom(...ANNOTATION_STATUSES),
    },
    { requiredKeys: [] },
  )

  it('returns exactly the annotations matching kind and status, in insertion order', () => {
    fc.assert(
      fc.property(fc.array(specArb, { maxLength: 30 }), filterArb, (specs, filter) => {
        let n = 0
        const store = new AnnotationStore({ next: () => `a${n++}` })
        for (const spec of specs) store.add(spec)
        const expected = store
          .all.filter((a) => (filter.kind === undefined || a.kind === filter.kind) && (filter.status === undefined || a.status === filter.status))
          .map((a) => a.id)
        expect(store.filter(filter).map((a) => a.id)).toEqual(expected)
      }),
      { numRuns: 100 },
    )
  })

  it('an empty filter returns every annotation', () => {
    fc.assert(
      fc.property(fc.array(specArb, { maxLength: 30 }), (specs) => {
        let n = 0
        const store = new AnnotationStore({ next: () => `a${n++}` })
        for (const spec of specs) store.add(spec)
        expect(store.filter({})).toEqual(store.all)
        expect(store.all).toHaveLength(specs.length)
      }),
      { numRuns: 100 },
    )
  })
})
