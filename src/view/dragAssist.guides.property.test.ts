// Feature: feature-batch-1, Property 21: Guides
// **Validates: Requirements 36.2**
import fc from 'fast-check'
import { describe, it, expect } from 'vitest'
import type { NodeBox } from '../domain/Geometry'
import { guides } from './DragAssist'

// Small ranges make alignments common; half-sizes give fractional centres.
const boxArb = (id: fc.Arbitrary<string>) =>
  fc.record({ id, x: fc.integer({ min: 0, max: 12 }), y: fc.integer({ min: 0, max: 12 }), width: fc.integer({ min: 1, max: 8 }), height: fc.integer({ min: 1, max: 8 }) })

const anchors = (start: number, size: number) => [start, start + size / 2, start + size]

function reference(moving: NodeBox, others: readonly NodeBox[], tolerance: number, axis: 'x' | 'y'): Set<number> {
  const out = new Set<number>()
  const span = (b: NodeBox) => (axis === 'x' ? anchors(b.x, b.width) : anchors(b.y, b.height))
  for (const o of others) {
    if (o.id === moving.id) continue
    for (const t of span(o)) for (const m of span(moving)) if (Math.abs(m - t) <= tolerance) out.add(t)
  }
  return out
}

describe('Property 21: Guides', () => {
  it('returns exactly the other-node coordinates the moving node lines up with, per axis', () => {
    fc.assert(
      fc.property(
        boxArb(fc.constant('moving')),
        fc.array(boxArb(fc.constantFrom('a', 'b', 'c', 'moving')), { maxLength: 6 }),
        fc.integer({ min: 0, max: 3 }),
        (moving, others, tolerance) => {
          const result = guides(moving, others, tolerance)
          expect(new Set(result.vertical)).toEqual(reference(moving, others, tolerance, 'x'))
          expect(new Set(result.horizontal)).toEqual(reference(moving, others, tolerance, 'y'))
          expect(result.vertical.length).toBe(new Set(result.vertical).size)
          expect(result.horizontal.length).toBe(new Set(result.horizontal).size)
        },
      ),
      { numRuns: 200 },
    )
  })
})
