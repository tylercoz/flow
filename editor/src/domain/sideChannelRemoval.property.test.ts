import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { History } from './History'
import { Navigator } from './Navigator'
import { workspaceArb } from './testing/workspaceArbitrary'
import type { Workspace } from './Workspace'

// Feature: feature-batch-1, Property 11: Side channel removal
// **Validates: Requirements 25.3, 26.2**
const kinds = {
  exception: {
    add: (w: Workspace, name: string) => w.addException(name).id,
    remove: (w: Workspace, id: string) => w.removeException(id),
    set: (d: ReturnType<typeof definitionOf>, ids: string[]) => d.setExceptions(ids),
    listed: (d: ReturnType<typeof definitionOf>) => d.exceptionIds,
  },
  log: {
    add: (w: Workspace, name: string) => w.addLogChannel(name).id,
    remove: (w: Workspace, id: string) => w.removeLogChannel(id),
    set: (d: ReturnType<typeof definitionOf>, ids: string[]) => d.setLogs(ids),
    listed: (d: ReturnType<typeof definitionOf>) => d.logIds,
  },
}
function definitionOf(w: Workspace, resourceId: string) {
  return w.resources.get(resourceId)!.definition!
}

describe('side channel removal', () => {
  it('Property 11: removing an Exception or Log Channel leaves no list entry, port node or Link on it, in one undo step', () => {
    fc.assert(
      fc.property(
        workspaceArb,
        fc.constantFrom('exception' as const, 'log' as const),
        fc.array(fc.record({ shown: fc.boolean(), alsoInOther: fc.boolean() }), { minLength: 1, maxLength: 4 }),
        fc.nat(),
        ({ workspace }, kind, specs, pick) => {
          const k = kinds[kind]
          const ids = specs.map((_, n) => k.add(workspace, `${kind}${n}`))
          const placedA = workspace.createPlacedResource(workspace.root, { kind: 'component', name: 'a' }, { x: 0, y: 0 })
          const placedB = workspace.createPlacedResource(workspace.root, { kind: 'component', name: 'b' }, { x: 50, y: 0 })
          const a = definitionOf(workspace, placedA.resourceId)
          const b = definitionOf(workspace, placedB.resourceId)
          k.set(a, ids)
          k.set(b, ids.filter((_, n) => specs[n].alsoInOther))
          const inner = workspace.createPlacedResource(a.diagram, { kind: 'database', name: 'd' }, { x: 0, y: 0 })
          const innerB = workspace.createPlacedResource(b.diagram, { kind: 'database', name: 'd' }, { x: 0, y: 0 })
          for (const def of [a, b]) {
            def.addPortPlacements(
              k.listed(def).filter((id) => specs[ids.indexOf(id)].shown).map((portId) => ({ portId, position: { x: 1, y: 2 } })),
            )
            const source = def === a ? inner : innerB
            for (const node of def.portPlacements) def.diagram.addLink(source.id, node.id, 'right', 'left')
          }

          const history = new History(workspace, new Navigator(workspace))
          history.start()
          const before = workspace.capture()
          const removed = ids[pick % ids.length]
          const others = ids.filter((id) => id !== removed)
          const keptNodes = (def: typeof a) => def.portPlacements.filter((n) => n.portId !== removed)
          const expectedNodes = [a, b].map((def) => keptNodes(def).map((n) => n.id))
          const expectedLinks = [a, b].map((def) => def.diagram.links.filter((l) => !def.portPlacements.some((n) => n.portId === removed && n.id === l.targetId)).length)

          k.remove(workspace, removed)

          for (const def of [a, b]) {
            expect(k.listed(def)).not.toContain(removed)
            expect(def.portPlacements.some((n) => n.portId === removed)).toBe(false)
          }
          for (const d of workspace.allDiagrams()) {
            for (const l of d.links) {
              for (const end of [l.sourceId, l.targetId]) {
                expect([a, b].some((def) => def.portPlacement(end)?.portId === removed)).toBe(false)
              }
            }
          }
          // Other channels, their nodes and their Links are untouched.
          expect(k.listed(a)).toEqual(others)
          expect([a, b].map((def) => def.portPlacements.map((n) => n.id))).toEqual(expectedNodes)
          expect([a, b].map((def) => def.diagram.links.length)).toEqual(expectedLinks)

          history.undo()
          expect(workspace.capture()).toBe(before)
          expect(history.canUndo).toBe(false)
        },
      ),
      { numRuns: 100 },
    )
  })
})
