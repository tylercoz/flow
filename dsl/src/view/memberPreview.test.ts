import { describe, expect, it } from 'vitest'
import { memberPreview } from './memberPreview'

describe('memberPreview', () => {
  it('shows every name up to the limit', () => {
    expect(memberPreview(['a', 'b'])).toEqual({ shown: ['a', 'b'], more: 0 })
    expect(memberPreview(['a', 'b', 'c', 'd', 'e'])).toEqual({ shown: ['a', 'b', 'c', 'd', 'e'], more: 0 })
  })
  it('counts the names beyond the limit', () => {
    expect(memberPreview(['a', 'b', 'c', 'd', 'e', 'f', 'g'])).toEqual({ shown: ['a', 'b', 'c', 'd', 'e'], more: 2 })
  })
  it('handles an empty list', () => {
    expect(memberPreview([])).toEqual({ shown: [], more: 0 })
  })
})
