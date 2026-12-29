import { Position } from '@xyflow/react'
import { describe, expect, it } from 'vitest'
import { loopsUnder } from './linkPath'
describe('loopsUnder', () => {
  it('is true only when both ends are bottom handles', () => {
    expect(loopsUnder(Position.Bottom, Position.Bottom)).toBe(true)
    expect(loopsUnder(Position.Right, Position.Left)).toBe(false)
    expect(loopsUnder(Position.Top, Position.Bottom)).toBe(false)
    expect(loopsUnder(Position.Bottom, Position.Top)).toBe(false)
  })
})
