import { describe, expect, it } from 'vitest'
import { boxesOf, bringUpOrigin } from './menuGeometry'
import { NODE_SIZE } from './nodeSize'
describe('bringUpOrigin', () => {
  it('sits 40 right of the placement and on its row', () => {
    expect(bringUpOrigin({ position: { x: 100, y: 50 }, size: { width: 300, height: 80 } })).toEqual({ x: 440, y: 50 })
  })
  it('prefers the measured size and falls back to the default', () => {
    expect(bringUpOrigin({ position: { x: 0, y: 0 }, size: { width: 300, height: 80 } }, { width: 100, height: 10 }).x).toBe(140)
    expect(bringUpOrigin({ position: { x: 0, y: 0 } }).x).toBe(NODE_SIZE.width + 40)
  })
})
describe('boxesOf', () => {
  it('combines position and size and skips unknown ids', () => {
    const pos = new Map([['a', { x: 1, y: 2 }]])
    expect(boxesOf(['a', 'gone'], (id) => pos.get(id), () => ({ width: 5, height: 6 }))).toEqual([{ id: 'a', x: 1, y: 2, width: 5, height: 6 }])
  })
})
