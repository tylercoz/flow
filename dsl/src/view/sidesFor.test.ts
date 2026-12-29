import { describe, expect, it } from 'vitest'
import { sidesFor } from './DiagramProjector'
const box = (x: number, y: number) => ({ x, y, width: 100, height: 50 })
describe('sidesFor', () => {
  it('keeps the right-to-left sides of a link that runs forward and while the layout is missing', () => {
    expect(sidesFor(box(0, 0), box(200, 0))).toBeNull()
    expect(sidesFor(undefined, box(200, 0))).toBeNull()
  })
  it('loops a link back to an earlier layer under both nodes', () => {
    expect(sidesFor(box(200, 0), box(0, 0))).toEqual({ source: 'bottom', target: 'bottom' })
  })
  it('joins the facing sides of two nodes in one layer', () => {
    expect(sidesFor(box(0, 0), box(20, 100))).toEqual({ source: 'bottom', target: 'top' })
    expect(sidesFor(box(0, 100), box(20, 0))).toEqual({ source: 'top', target: 'bottom' })
  })
})
