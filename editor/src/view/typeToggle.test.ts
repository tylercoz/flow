import { describe, expect, it } from 'vitest'
import { toggleType } from './typeToggle'
describe('toggleType', () => {
  it('adds an absent id and keeps nullable', () => {
    expect(toggleType({ typeIds: ['a'], nullable: true }, 'b')).toEqual({ typeIds: ['a', 'b'], nullable: true })
  })
  it('removes a present id', () => {
    expect(toggleType({ typeIds: ['a', 'b'], nullable: false }, 'a')).toEqual({ typeIds: ['b'], nullable: false })
  })
  it('clears nullable when the last type is removed', () => {
    expect(toggleType({ typeIds: ['a'], nullable: true }, 'a')).toEqual({ typeIds: [], nullable: false })
  })
})
