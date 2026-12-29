// Feature: feature-batch-1, Property 2: Display name
// **Validates: Requirements 3.1, 3.2**
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { DataType } from '../domain/DataType'
import { Resource } from '../domain/Resource'
import { displayName } from './displayName'

const typeList = fc
  .uniqueArray(fc.record({ id: fc.uuid(), name: fc.string({ minLength: 1 }) }), { minLength: 1, selector: (t) => t.id })

describe('Property 2: Display name', () => {
  it('shows the name when non-empty, else the type name, and never changes the stored name', () => {
    fc.assert(
      fc.property(
        typeList,
        fc.nat(),
        fc.constantFrom('artifact', 'input-object'),
        fc.oneof(fc.constant(''), fc.string()),
        (types: DataType[], index, kind, name) => {
          const type = types[index % types.length]
          const resource = new Resource('r1', kind, name, type.id, null, () => {})
          const shown = displayName(resource, types, 'Unnamed')
          expect(shown).toBe(name !== '' ? name : type.name)
          expect(resource.name).toBe(name)
        },
      ),
      { numRuns: 100 },
    )
  })
})
