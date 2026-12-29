import { describe, expect, it } from 'vitest'
import { hasContents } from './hasContents'

describe('hasContents', () => {
  it('is false for a level with nothing on it', () => {
    expect(hasContents({ placements: [], shapes: [] })).toBe(false)
  })

  it('is true for a level with a placement', () => {
    expect(hasContents({ placements: [{}], shapes: [] })).toBe(true)
  })

  it('is true for a level with only a shape', () => {
    expect(hasContents({ placements: [], shapes: [{}] })).toBe(true)
  })
})
