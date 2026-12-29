// Feature: feature-batch-1, Property 15: Alignment
// **Validates: Requirements 31.1, 31.2**
import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { align, distribute, type AlignMode, type Axis, type NodeBox } from './Geometry'

const EPS = 1e-9
const box = fc.record({
  x: fc.integer({ min: -500, max: 500 }),
  y: fc.integer({ min: -500, max: 500 }),
  width: fc.integer({ min: 1, max: 200 }),
  height: fc.integer({ min: 1, max: 200 }),
})
const selection = fc
  .array(box, { minLength: 1, maxLength: 8 })
  .map((bs): NodeBox[] => bs.map((b, i) => ({ id: `n${i}`, ...b })))
const mode = fc.constantFrom<AlignMode>('left', 'right', 'top', 'bottom', 'centreH', 'centreV')
const axis = fc.constantFrom<Axis>('x', 'y')

const apply = (nodes: NodeBox[], m: Map<string, { x: number; y: number }>): NodeBox[] =>
  nodes.map((n) => ({ ...n, ...m.get(n.id)! }))

const coordinate = (n: NodeBox, md: AlignMode): number =>
  ({ left: n.x, right: n.x + n.width, top: n.y, bottom: n.y + n.height, centreH: n.x + n.width / 2, centreV: n.y + n.height / 2 })[md]

describe('Property 15: Alignment', () => {
  it('align equalises one coordinate, keeps the other, and is idempotent', () => {
    fc.assert(
      fc.property(selection, mode, (nodes, md) => {
        const moved = align(nodes, md)
        const after = apply(nodes, moved)
        const targets = after.map((n) => coordinate(n, md))
        for (const t of targets) expect(Math.abs(t - targets[0])).toBeLessThan(EPS)
        const horizontal = md === 'left' || md === 'right' || md === 'centreH'
        nodes.forEach((n, i) => {
          if (horizontal) expect(after[i].y).toBe(n.y)
          else expect(after[i].x).toBe(n.x)
        })
        const again = apply(after, align(after, md))
        again.forEach((n, i) => {
          expect(Math.abs(n.x - after[i].x)).toBeLessThan(EPS)
          expect(Math.abs(n.y - after[i].y)).toBeLessThan(EPS)
        })
      }),
      { numRuns: 100 },
    )
  })

  it('distribute makes neighbour gaps equal, keeps the other axis and outer nodes, and is idempotent', () => {
    // Gaps are non-negative so the order along the axis survives redistribution.
    const row = fc.record({
      sizes: fc.array(fc.integer({ min: 1, max: 100 }), { minLength: 3, maxLength: 8 }),
      gaps: fc.array(fc.integer({ min: 0, max: 100 }), { minLength: 7, maxLength: 7 }),
      cross: fc.array(fc.integer({ min: -500, max: 500 }), { minLength: 8, maxLength: 8 }),
      origin: fc.integer({ min: -500, max: 500 }),
    })
    fc.assert(
      fc.property(row, axis, ({ sizes, gaps, cross, origin }, ax) => {
        const other: Axis = ax === 'x' ? 'y' : 'x'
        let cursor = origin
        const nodes: NodeBox[] = sizes.map((s, i) => {
          const n = { id: `n${i}`, x: 0, y: 0, width: s, height: s }
          n[ax] = cursor
          n[other] = cross[i]
          cursor += s + gaps[i]
          return n
        })
        const after = apply(nodes, distribute(nodes, ax))
        const size = (n: NodeBox) => (ax === 'x' ? n.width : n.height)
        const sorted = [...after].sort((a, b) => a[ax] - b[ax])
        const gapList = sorted.slice(1).map((n, i) => n[ax] - (sorted[i][ax] + size(sorted[i])))
        for (const g of gapList) expect(Math.abs(g - gapList[0])).toBeLessThan(1e-6)
        after.forEach((n, i) => expect(n[other]).toBe(nodes[i][other]))
        expect(after[0][ax]).toBe(nodes[0][ax])
        expect(Math.abs(after[after.length - 1][ax] - nodes[nodes.length - 1][ax])).toBeLessThan(1e-6)
        const again = apply(after, distribute(after, ax))
        again.forEach((n, i) => expect(Math.abs(n[ax] - after[i][ax])).toBeLessThan(1e-6))
      }),
      { numRuns: 100 },
    )
  })
})
