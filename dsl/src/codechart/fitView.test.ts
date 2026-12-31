import { describe, expect, it } from 'vitest'
import type { ChartLayout } from '../codelayout/types'
import { computeFit } from './fitView'

const layout = (width: number, height: number, nodes: [number, number][] = []): ChartLayout => ({ width, height, edges: [], nodes: nodes.map(([x, y], i) => ({ id: `n${i}`, x, y, width: 100, height: 40 })) })

describe('computeFit', () => {
  it('centres a small level at zoom 1', () => {
    const f = computeFit(layout(400, 200), 1000, 600)
    expect(f.viewport.zoom).toBe(1)
    expect(f.viewport.x).toBe(300)
    expect(f.outside).toBe(0)
  })
  it('shrinks a level to fit while that stays at 0.35 or more', () => {
    const f = computeFit(layout(2400, 1200), 1000, 700)
    expect(f.viewport.zoom).toBeCloseTo(952 / 2400)
    expect(f.outside).toBe(0)
  })
  it('fits a 48-node level at zoom 0.3 when the minimum is 0.25, where the readable minimum left nodes outside', () => {
    const nodes: [number, number][] = [[0, 0], [3300, 2000]]
    expect(computeFit(layout(3400, 2100, nodes), 1000, 700).outside).toBe(1)
    const f = computeFit(layout(3400, 2100, nodes), 1000, 700, 0.25)
    expect(f.outside).toBe(0)
    expect(f.viewport.zoom).toBeCloseTo(952 / 3400)
  })
  it('keeps text readable on a huge level and counts the nodes left outside', () => {
    const f = computeFit(layout(6000, 4000, [[0, 0], [100, 100], [3000, 0], [0, 3000]]), 1000, 700)
    expect(f.viewport).toEqual({ x: 24, y: 24, zoom: 0.7 })
    expect(f.outside).toBe(2)
  })
})
