import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { DomainError } from './DomainError'
import { CounterIds } from './testing/workspaceArbitrary'
import { Workspace } from './Workspace'
const origin = { x: 0, y: 0 }
const TYPE_COUNT = 6
const refs = fc.uniqueArray(fc.nat(TYPE_COUNT - 1), { maxLength: 3 })
const scenarioArb = fc.record({
  // A struct field refers to a type with a lower index than its owner (target is reduced modulo owner), so the struct graph stays acyclic.
  structFields: fc.array(fc.record({ owner: fc.integer({ min: 1, max: TYPE_COUNT - 1 }), target: fc.nat(TYPE_COUNT - 2) }), { maxLength: 4 }),
  components: fc.array(
    fc.record({ inputs: fc.array(refs, { maxLength: 2 }), outputs: fc.array(refs, { maxLength: 2 }), locals: fc.array(refs, { maxLength: 2 }) }),
    { maxLength: 2 },
  ),
  entries: fc.array(refs, { maxLength: 3 }),
  artifacts: fc.array(fc.nat(TYPE_COUNT - 1), { maxLength: 2 }),
  pick: fc.nat(TYPE_COUNT - 1),
})
// Feature: feature-batch-1, Property 9: Type removal
describe('Property 9: Type removal', () => {
  // **Validates: Requirements 22.6**
  it('Feature: feature-batch-1, Property 9: Type removal throws TYPE_IN_USE exactly when a use site refers to the type', () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const w = Workspace.empty(new CounterIds())
        while (w.types.length < TYPE_COUNT) w.addType(`t${w.types.length}`)
        const id = (i: number) => w.types[i].id
        const ids = (list: number[]) => list.map(id)
        s.structFields.forEach((f, n) => {
          const owner = w.types[f.owner]
          const target = f.target % f.owner
          w.setTypeShape(owner.id, { kind: 'struct', values: [], fields: [...(owner.fields ?? []), { name: `f${n}`, typeId: id(target) }] })
        })
        s.components.forEach((c, n) => {
          const { resourceId } = w.createPlacedResource(w.root, { kind: 'component', name: `c${n}` }, origin)
          const port = (list: number[], p: number) => ({ name: `p${p}`, typeIds: ids(list) })
          w.setPorts(resourceId, 'inputs', c.inputs.map(port))
          w.setPorts(resourceId, 'outputs', c.outputs.map(port))
          w.resources.get(resourceId)!.definition!.setLocalVariables(c.locals.map((l, p) => ({ name: `v${p}`, typeIds: ids(l) })))
        })
        if (s.entries.length > 0) {
          const { resourceId } = w.createPlacedResource(w.root, { kind: 'configuration', name: 'cfg' }, origin)
          w.setConfigEntries(resourceId, s.entries.map((e, n) => ({ key: `k${n}`, typeIds: ids(e), note: '' })))
        }
        s.artifacts.forEach((a, n) => w.createPlacedResource(w.root, { kind: 'artifact', name: `a${n}`, typeId: id(a) }, origin))

        const target = id(s.pick)
        const used =
          w.types.some((t) => t.id !== target && t.fields?.some((f) => f.typeId === target)) ||
          w.resources.all.some(
            (r) =>
              r.typeId === target ||
              !!r.entries?.some((e) => e.typeIds.includes(target)) ||
              !!r.definition &&
                [...r.definition.inputs, ...r.definition.outputs].some((p) => p.typeIds.includes(target)) ||
              !!r.definition?.localVariables.some((v) => v.typeIds?.includes(target)),
          )
        const before = w.capture()
        if (used) {
          expect(() => w.removeType(target)).toThrow(DomainError)
          try {
            w.removeType(target)
          } catch (e) {
            expect((e as DomainError).code).toBe('TYPE_IN_USE')
          }
          expect(w.capture()).toBe(before)
        } else {
          const others = w.types.filter((t) => t.id !== target).map((t) => t.id)
          w.removeType(target)
          expect(w.types.map((t) => t.id)).toEqual(others)
        }
      }),
      { numRuns: 200 },
    )
  })
})
