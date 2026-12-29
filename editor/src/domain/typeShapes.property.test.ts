import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { DataType, TypeKind } from './DataType'
import { DomainError } from './DomainError'
import { checkStructs } from './TypeShapeRules'
import { CounterIds } from './testing/workspaceArbitrary'
import { Workspace } from './Workspace'

// Feature: feature-batch-1, Property 8: Struct cycles
// Reference model: white/grey/black depth-first search over struct -> field type edges.
function hasCycle(types: readonly DataType[]): boolean {
  const byId = new Map(types.map((t) => [t.id, t]))
  const colour = new Map<string, 'grey' | 'black'>()
  const visit = (id: string): boolean => {
    const state = colour.get(id)
    if (state === 'grey') return true
    if (state === 'black') return false
    colour.set(id, 'grey')
    const t = byId.get(id)
    const cyclic = t?.kind === 'struct' && (t.fields ?? []).some((f) => visit(f.typeId))
    colour.set(id, 'black')
    return cyclic
  }
  return types.some((t) => visit(t.id))
}

const IDS = ['a', 'b', 'c', 'd', 'e', 'f']
const kindArb = fc.constantFrom<TypeKind>('primitive', 'enum', 'struct')
const fieldsArb = (count: number) =>
  fc.array(fc.record({ name: fc.constantFrom('x', 'y', 'z'), typeId: fc.integer({ min: 0, max: count - 1 }) }), { maxLength: 4 })

describe('struct cycles', () => {
  // **Validates: Requirements 22.4**
  it('Property 8: checkStructs reports TYPE_CYCLE exactly when the reference DFS finds a cycle', () => {
    const typesArb = fc.integer({ min: 1, max: 6 }).chain((n) =>
      fc.tuple(...Array.from({ length: n }, () => fc.tuple(kindArb, fieldsArb(n)))).map((specs) =>
        specs.map(([kind, fields], i): DataType => ({
          id: IDS[i],
          name: IDS[i],
          kind,
          // Non-struct types may carry stray fields; they must be ignored.
          fields: fields.map((f) => ({ name: f.name, typeId: IDS[f.typeId] })),
        })),
      ),
    )
    fc.assert(
      fc.property(typesArb, (types) => {
        const error = checkStructs(types)
        expect(error !== null).toBe(hasCycle(types))
        if (error) expect(error.code).toBe('TYPE_CYCLE')
      }),
      { numRuns: 200 },
    )
  })

  // **Validates: Requirements 22.4**
  it('Property 8: setTypeShape rejects exactly the shapes that create a cycle and leaves the workspace unchanged', () => {
    const opsArb = fc.integer({ min: 1, max: 6 }).chain((n) =>
      fc.tuple(
        fc.constant(n),
        fc.array(fc.record({ target: fc.integer({ min: 0, max: n - 1 }), kind: kindArb, fields: fieldsArb(n) }), { minLength: 1, maxLength: 12 }),
      ),
    )
    fc.assert(
      fc.property(opsArb, ([n, ops]) => {
        const workspace = Workspace.empty(new CounterIds())
        const ids = Array.from({ length: n }, (_, i) => workspace.addType(`T${i}`).id)
        for (const op of ops) {
          const fields = op.fields.map((f) => ({ name: f.name, typeId: ids[f.typeId] }))
          const id = ids[op.target]
          const expected = hasCycle(workspace.types.map((t) => (t.id === id ? { ...t, kind: op.kind, fields } : t)))
          const before = JSON.stringify(workspace.capture())
          let thrown: unknown = null
          try {
            workspace.setTypeShape(id, { kind: op.kind, values: [], fields })
          } catch (e) {
            thrown = e
          }
          expect(thrown !== null).toBe(expected)
          if (thrown) {
            expect(thrown).toBeInstanceOf(DomainError)
            expect((thrown as DomainError).code).toBe('TYPE_CYCLE')
            expect(JSON.stringify(workspace.capture())).toBe(before)
          }
        }
      }),
      { numRuns: 200 },
    )
  })
})
