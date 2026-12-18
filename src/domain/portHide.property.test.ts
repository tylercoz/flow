import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { History } from './History'
import { Navigator } from './Navigator'
import { portNodeHandleIds } from './Port'
import { workspaceArb } from './testing/workspaceArbitrary'

describe('hidden port', () => {
  // Feature: feature-batch-1, Property 12: Hidden port
  // **Validates: Requirements 27.2**
  it('Property 12: hiding a port leaves no node of it and no Link on one, as one undo step', () => {
    fc.assert(
      fc.property(
        workspaceArb,
        fc.array(fc.integer({ min: 1, max: 2 }), { minLength: 7, maxLength: 7 }),
        fc.nat({ max: 6 }),
        ({ workspace }, nodeCounts, hiddenIndex) => {
          const placed = workspace.createPlacedResource(workspace.root, { kind: 'component', name: 'c' }, { x: 0, y: 0 })
          const owner = workspace.resources.get(placed.resourceId)!.definition!
          const level = owner.diagram

          workspace.setPorts(placed.resourceId, 'inputs', [{ name: 'in', typeIds: [] }])
          workspace.setPorts(placed.resourceId, 'outputs', [{ name: 'out', typeIds: [] }])
          owner.setLocalVariables([{ name: 'v' }])
          const env = workspace.addEnvironmentVariable('E')
          owner.setEnvironmentVariables([env.id])
          const exception = workspace.addException('X')
          owner.setExceptions([exception.id])
          const log = workspace.addLogChannel('L')
          owner.setLogs([log.id])
          const config = workspace.createPlacedResource(workspace.root, { kind: 'configuration', name: 'cfg' }, { x: 0, y: 0 })
          workspace.setConfigEntries(config.resourceId, [{ key: 'k', typeIds: [], note: '' }])
          owner.setConfigurations([config.resourceId])

          const ports = [
            owner.inputs[0].id,
            owner.outputs[0].id,
            owner.localVariables[0].id,
            env.id,
            exception.id,
            log.id,
            owner.configurationEntries()[0].id,
          ]
          ports.forEach((portId, n) => {
            // Several nodes may show one port; a port the component already shows by default is not duplicated by the test.
            const have = owner.portPlacements.filter((p) => p.portId === portId).length
            const more = Math.max(0, nodeCounts[n] - have)
            owner.addPortPlacements(Array.from({ length: more }, (_, k) => ({ portId, position: { x: 100 * n, y: 50 * k } })))
          })

          // A resource of the Level supplies the other end of every Link.
          const inner = workspace.createPlacedResource(level, { kind: 'database', name: 'd' }, { x: 500, y: 0 })
          for (const node of owner.portPlacements) {
            const role = owner.portRole(node.id)!
            const asSource = portNodeHandleIds(role, 'source')
            if (asSource.length > 0) level.addLink(node.id, inner.id, asSource[0], 'left')
            else level.addLink(inner.id, node.id, 'right', portNodeHandleIds(role, 'target')[0])
          }

          const history = new History(workspace, new Navigator(workspace))
          history.start()
          const before = workspace.capture()

          const hidden = ports[hiddenIndex]
          const removed = new Set(owner.portPlacements.filter((n) => n.portId === hidden).map((n) => n.id))
          const otherLinks = level.links.filter((l) => !removed.has(l.sourceId) && !removed.has(l.targetId)).map((l) => l.id)
          expect(removed.size).toBeGreaterThan(0)

          owner.removePortPlacements([...removed])

          expect(owner.portPlacements.some((n) => n.portId === hidden)).toBe(false)
          for (const l of level.links) {
            expect(removed.has(l.sourceId)).toBe(false)
            expect(removed.has(l.targetId)).toBe(false)
          }
          expect(level.links.map((l) => l.id)).toEqual(otherLinks)

          // One undo step restores the nodes and their Links.
          history.undo()
          expect(workspace.capture()).toBe(before)
          expect(history.canUndo).toBe(false)

          // The port is still live, so it can be shown again.
          // Undo replaces the model objects, so the definition is looked up again.
          const restored = workspace.resources.get(placed.resourceId)!.definition!
          restored.removePortPlacements([...removed])
          const [again] = restored.addPortPlacements([{ portId: hidden, position: { x: 0, y: 0 } }])
          expect(restored.portPlacement(again.id)?.portId).toBe(hidden)
        },
      ),
      { numRuns: 100 },
    )
  })
})
