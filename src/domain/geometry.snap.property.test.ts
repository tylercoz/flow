// Feature: feature-batch-1, Property 16: Snap centre
// **Validates: Requirements 32.1**
import { describe, it } from 'vitest'
import fc from 'fast-check'
import { snapCentre, type NodeBox } from './Geometry'

// Integer inputs keep every value (including size / 2) exactly representable; EPS covers the final multiply.
const EPS = 1e-6

const nodeArb = fc.record({
  id: fc.constant('n'),
  x: fc.integer({ min: -5000, max: 5000 }),
  y: fc.integer({ min: -5000, max: 5000 }),
  width: fc.integer({ min: 1, max: 600 }),
  height: fc.integer({ min: 1, max: 600 }),
})
const gridArb = fc.oneof(fc.constantFrom(1, 10, 20), fc.integer({ min: 1, max: 100 }))

const centres = (n: NodeBox, p: { x: number; y: number }) => ({
  snapped: { x: p.x + n.width / 2, y: p.y + n.height / 2 },
  original: { x: n.x + n.width / 2, y: n.y + n.height / 2 },
})

describe('Property 16: Snap centre', () => {
  it('snaps to a grid multiple within half a step, and is idempotent', () => {
    fc.assert(
      fc.property(nodeArb, gridArb, (node, grid) => {
        const p = snapCentre(node, grid)
        const { snapped, original } = centres(node, p)
        for (const axis of ['x', 'y'] as const) {
          const k = snapped[axis] / grid
          if (Math.abs(k - Math.round(k)) > EPS) return false
          if (Math.abs(snapped[axis] - original[axis]) > grid / 2 + EPS) return false
        }
        const again = snapCentre({ ...node, x: p.x, y: p.y }, grid)
        return Math.abs(again.x - p.x) <= EPS && Math.abs(again.y - p.y) <= EPS
      }),
      { numRuns: 200 },
    )
  })
})
