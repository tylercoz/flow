import { Position } from '@xyflow/react'
import { describe, expect, it } from 'vitest'
import { backLinkPath, loopsUnder, roundedPath, routePath, routePathUnderLabel, topOfLine } from './linkPath'
describe('loopsUnder', () => {
  it('is true only when both ends are bottom handles', () => {
    expect(loopsUnder(Position.Bottom, Position.Bottom)).toBe(true)
    expect(loopsUnder(Position.Right, Position.Left)).toBe(false)
    expect(loopsUnder(Position.Top, Position.Bottom)).toBe(false)
    expect(loopsUnder(Position.Bottom, Position.Top)).toBe(false)
  })
})
const base = { source: { x: 500, y: 100 }, target: { x: 50, y: 150 }, bottom: 300, right: 500, left: 50, lane: 0, merged: false }
const ys = (path: string) => [...path.matchAll(/[LQM] (?:[\d.-]+ [\d.-]+ )?([\d.-]+) ([\d.-]+)/g)].map((m) => Number(m[2]))
describe('backLinkPath', () => {
  it('runs below both nodes and ends on the target port', () => {
    const { path, labelY } = backLinkPath(base)
    expect(Math.max(...ys(path))).toBeGreaterThan(base.bottom)
    expect(labelY).toBeGreaterThan(base.bottom)
    expect(path.endsWith('L 50 150')).toBe(true)
    expect(path.startsWith('M 500 100')).toBe(true)
  })
  it('gives each lane its own run', () => {
    const [a, b] = [backLinkPath(base), backLinkPath({ ...base, lane: 1 })]
    expect(b.labelY).toBeGreaterThan(a.labelY)
    expect(b.path).not.toBe(a.path)
  })
  it('merged links rise at the same place whatever the lane', () => {
    const rise = (lane: number) => backLinkPath({ ...base, lane, merged: true }).path.split(' L ').at(-2)
    expect(rise(0)).toBe(rise(2))
  })
})
describe('roundedPath', () => {
  it('leaves a straight line as it is and rounds a corner', () => {
    expect(roundedPath([{ x: 0, y: 0 }, { x: 10, y: 0 }], 12)).toBe('M 0 0 L 10 0')
    expect(roundedPath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], 4)).toContain('Q 10 0 10 4')
  })
})
describe('back link clearance', () => {
  it('drops beside a wider neighbour in the column of the source, not through it', () => {
    const { path } = backLinkPath({ ...base, right: 560 })
    expect(path).toContain('L 576 ')
  })
})
describe('routePath', () => {
  it('puts the first and last run on the ports and keeps the middle bends', () => {
    const route = [{ x: 100, y: 0 }, { x: 150, y: 0 }, { x: 150, y: 80 }, { x: 300, y: 80 }, { x: 300, y: 40 }, { x: 350, y: 40 }]
    const path = routePath(route, { x: 100, y: 20 }, { x: 350, y: 60 })
    expect(path.startsWith('M 100 20 L 138 20')).toBe(true)
    expect(path).toContain('Q 150 80')
    expect(path.endsWith('L 350 60')).toBe(true)
  })
  it('bends once between the ends when ELK gave a straight line', () => {
    expect(routePath([{ x: 0, y: 0 }, { x: 100, y: 0 }], { x: 0, y: 0 }, { x: 100, y: 30 })).toContain('L 50 ')
  })
})
describe('topOfLine', () => {
  const step = [{ x: 0, y: 30 }, { x: 50, y: 30 }, { x: 50, y: 10 }, { x: 100, y: 10 }]
  it('is the highest point of the line within the range, a vertical run included', () => {
    expect(topOfLine(step, 20, 40)).toBe(30)
    expect(topOfLine(step, 40, 60)).toBe(10)
  })
  it('reads a sloped segment at the range ends', () => {
    expect(topOfLine([{ x: 0, y: 0 }, { x: 100, y: 100 }], 50, 80)).toBe(50)
  })
  it('is null when the line does not reach the range', () => {
    expect(topOfLine(step, 200, 300)).toBeNull()
  })
})

describe('routePathUnderLabel', () => {
  it('runs at ELK height under the label span, joined by vertical jogs', () => {
    const elk = [{ x: 0, y: 40 }, { x: 200, y: 40 }]
    const d = routePathUnderLabel(elk, { x: 0, y: 10 }, { x: 200, y: 10 }, { from: 80, to: 120 })
    expect(d).toContain('Q 80 40')
    expect(d).toContain('Q 120 40')
  })
})
