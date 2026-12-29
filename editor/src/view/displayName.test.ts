import { describe, expect, it } from 'vitest'
import { displayName } from './displayName'

const types = [{ id: 't1', name: 'Invoice' }]

describe('displayName', () => {
  it('returns the name when non-empty', () => {
    expect(displayName({ name: 'My file', typeId: 't1' }, types, 'Unnamed')).toBe('My file')
  })
  it('falls back to the Data Type name for an unnamed typed resource', () => {
    expect(displayName({ name: '', typeId: 't1' }, types, 'Unnamed')).toBe('Invoice')
  })
  it('uses the caller fallback when unnamed and untyped', () => {
    expect(displayName({ name: '', typeId: null }, types, 'Unnamed')).toBe('Unnamed')
    expect(displayName({ name: '', typeId: null }, types)).toBe('')
  })
})
