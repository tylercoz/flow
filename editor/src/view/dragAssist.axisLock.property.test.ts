// Feature: feature-batch-1, Property 20: Axis lock
// Validates: Requirements 36.1
import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { lockAxis } from './DragAssist'

const coord = fc.oneof(
  fc.integer({ min: -100000, max: 100000 }),
  fc.double({ min: -100000, max: 100000, noNaN: true, noDefaultInfinity: true }),
)
const point = fc.record({ x: coord, y: coord })

describe('Property 20: Axis lock', () => {
  it('changes only the coordinate with the larger absolute delta (x on ties)', () => {
    fc.assert(
      fc.property(point, point, (start, current) => {
        const r = lockAxis(start, current)
        const xDominant = Math.abs(current.x - start.x) >= Math.abs(current.y - start.y)
        if (xDominant) expect(r).toEqual({ x: current.x, y: start.y })
        else expect(r).toEqual({ x: start.x, y: current.y })
        expect(r.x !== start.x && r.y !== start.y).toBe(false)
      }),
      { numRuns: 200 },
    )
  })

  it('returns start when current equals start', () => {
    fc.assert(
      fc.property(point, (start) => {
        expect(lockAxis(start, { ...start })).toEqual(start)
      }),
      { numRuns: 100 },
    )
  })

  it('is idempotent relative to the same start', () => {
    fc.assert(
      fc.property(point, point, (start, current) => {
        const once = lockAxis(start, current)
        expect(lockAxis(start, once)).toEqual(once)
      }),
      { numRuns: 200 },
    )
  })
})
