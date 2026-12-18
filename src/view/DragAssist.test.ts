import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { guides, lockAxis } from './DragAssist'

describe('lockAxis', () => {
  it('keeps the dominant axis and pins the other to the start', () => {
    expect(lockAxis({ x: 10, y: 10 }, { x: 50, y: 20 })).toEqual({ x: 50, y: 10 })
    expect(lockAxis({ x: 10, y: 10 }, { x: 15, y: -40 })).toEqual({ x: 10, y: -40 })
  })
  it('is idempotent', () => {
    const n = fc.integer({ min: -1000, max: 1000 })
    fc.assert(
      fc.property(n, n, n, n, (sx, sy, cx, cy) => {
        const once = lockAxis({ x: sx, y: sy }, { x: cx, y: cy })
        expect(lockAxis({ x: sx, y: sy }, once)).toEqual(once)
      }),
    )
  })
})

describe('guides', () => {
  const other = { id: 'b', x: 100, y: 100, width: 100, height: 50 }
  it('reports the other node line a left, centre or right lines up with', () => {
    // Moving centre x = 150 equals the other's centre x.
    expect(guides({ id: 'a', x: 130, y: 0, width: 40, height: 10 }, [other], 2).vertical).toEqual([150])
    // Moving bottom = 99 is within 2 of the other's top.
    expect(guides({ id: 'a', x: 0, y: 89, width: 10, height: 10 }, [other], 2).horizontal).toEqual([100])
  })
  it('reports nothing beyond the tolerance', () => {
    expect(guides({ id: 'a', x: 0, y: 0, width: 10, height: 10 }, [other], 2)).toEqual({ vertical: [], horizontal: [] })
  })
})
