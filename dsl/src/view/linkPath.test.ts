import { Position } from '@xyflow/react'
import { describe, expect, it } from 'vitest'
import { backLinkPath, loopsUnder, roundedPath } from './linkPath'
describe('loopsUnder', () => {
  it('is true only when both ends are bottom handles', () => {
    expect(loopsUnder(Position.Bottom, Position.Bottom)).toBe(true)
    expect(loopsUnder(Position.Right, Position.Left)).toBe(false)
    expect(loopsUnder(Position.Top, Position.Bottom)).toBe(false)
    expect(loopsUnder(Position.Bottom, Position.Top)).toBe(false)
  })
})
const base = { source: { x: 500, y: 100 }, target: { x: 50, y: 150 }, bottom: 300, lane: 0, merged: false }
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
