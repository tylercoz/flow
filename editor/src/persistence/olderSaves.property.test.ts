// Feature: feature-batch-1, Property 10: Older saves load
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { CounterIds, workspaceArb } from '../domain/testing/workspaceArbitrary'
import { Workspace } from '../domain/Workspace'
import { WorkspaceSerializer } from './WorkspaceSerializer'

type Obj = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

// Rewrites a current snapshot into the v16 or v17 shape: one `typeId` per port and entry, and none of the later fields.
function toLegacy(current: unknown, version: 16 | 17): Obj {
  const snapshot = JSON.parse(JSON.stringify(current)) as Obj
  snapshot.schemaVersion = version
  const legacyType = (item: Obj) => {
    item.typeId = item.typeIds[0] ?? null
    delete item.typeIds
    delete item.nullable
  }
  for (const r of snapshot.resources as Obj[]) {
    for (const p of [...(r.component?.inputs ?? []), ...(r.component?.outputs ?? [])]) legacyType(p)
    for (const e of r.entries ?? []) legacyType(e)
    for (const v of r.component?.localVariables ?? []) {
      delete v.typeIds
      delete v.nullable
      delete v.format
    }
  }
  return snapshot
}

describe('Property 10: Older saves load', () => {
  const serializer = new WorkspaceSerializer()
  // **Validates: Requirements 12.1, 22.5, 25.4**
  it('Feature: feature-batch-1, Property 10: Older saves load', () => {
    fc.assert(
      fc.property(workspaceArb, fc.constantFrom<16 | 17>(16, 17), ({ workspace }, version) => {
        const legacy = toLegacy(serializer.serialize(workspace), version)
        const loaded = serializer.deserialize(structuredClone(legacy))
        expect(loaded.schemaVersion).toBe(18)
        for (const [i, r] of (legacy.resources as Obj[]).entries()) {
          const lists = [
            [r.component?.inputs, loaded.resources[i].component?.inputs],
            [r.component?.outputs, loaded.resources[i].component?.outputs],
            [r.entries, loaded.resources[i].entries],
          ]
          for (const [before, after] of lists) {
            for (const [j, item] of (before ?? []).entries()) {
              expect(after[j].typeIds).toEqual(item.typeId === null ? [] : [item.typeId])
            }
          }
        }
        const restored = Workspace.restore(loaded, new CounterIds())
        expect(serializer.deserialize(JSON.parse(JSON.stringify(serializer.serialize(restored))))).toEqual(loaded)
      }),
      { numRuns: 100 },
    )
  })
})
