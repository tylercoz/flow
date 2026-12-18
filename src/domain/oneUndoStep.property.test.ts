import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { align, distribute, type AlignMode, type Axis, type NodeBox } from './Geometry'
import { History } from './History'
import { Navigator } from './Navigator'
import { positionArb, workspaceArb } from './testing/workspaceArbitrary'

// Feature: feature-batch-1, Property 29: One undo step
// **Validates: Requirements 25.3, 27.2, 30.4, 31.3, 43.5**
const operationArb = fc.oneof(
  fc.record({ op: fc.constant('relocate' as const), picks: fc.array(fc.boolean(), { minLength: 4, maxLength: 4 }), origin: positionArb }),
  fc.record({
    op: fc.constant('align' as const),
    mode: fc.constantFrom<AlignMode>('left', 'right', 'top', 'bottom', 'centreH', 'centreV'),
    picks: fc.array(fc.boolean(), { minLength: 4, maxLength: 4 }),
  }),
  fc.record({ op: fc.constant('distribute' as const), axis: fc.constantFrom<Axis>('x', 'y'), picks: fc.array(fc.boolean(), { minLength: 4, maxLength: 4 }) }),
  fc.record({ op: fc.constant('transform' as const), target: fc.constantFrom('repository', 'user', 'directory', 'library', 'text') }),
  fc.record({ op: fc.constant('removeSideChannel' as const), log: fc.boolean() }),
  fc.record({ op: fc.constant('hidePort' as const) }),
)

describe('Property 29: One undo step', () => {
  it('one undo restores the capture taken before any compound operation', () => {
    fc.assert(
      fc.property(workspaceArb, operationArb, ({ workspace }, operation) => {
        const placed = workspace.createPlacedResource(workspace.root, { kind: 'component', name: 'owner' }, { x: 0, y: 0 })
        const owner = workspace.resources.get(placed.resourceId)!.definition!
        const level = owner.diagram
        const exception = workspace.addException('X')
        const log = workspace.addLogChannel('L')
        owner.setExceptions([exception.id])
        owner.setLogs([log.id])
        const shown = owner.addPortPlacements([
          { portId: exception.id, position: { x: 10, y: 10 } },
          { portId: log.id, position: { x: 10, y: 200 } },
        ])
        const nodes = [
          workspace.createPlacedResource(level, { kind: 'database', name: 'a' }, { x: 300, y: 40 }),
          workspace.createPlacedResource(level, { kind: 'database', name: 'b' }, { x: 520, y: 180 }),
          workspace.createPlacedResource(level, { kind: 'database', name: 'c' }, { x: 700, y: 90 }),
          workspace.createPlacedResource(level, { kind: 'database', name: 'd' }, { x: 900, y: 300 }),
        ]
        level.addLink(nodes[0].id, nodes[1].id, 'right', 'left')
        level.addLink(nodes[1].id, nodes[2].id, 'right', 'left')
        level.addLink(nodes[2].id, shown[0].id, 'right', 'left')

        const history = new History(workspace, new Navigator(workspace))
        history.start()
        const before = workspace.capture()
        const chosen = (picks: boolean[]) => nodes.filter((_, i) => picks[i])
        const boxes = (picks: boolean[]): NodeBox[] =>
          chosen(picks).map((n) => ({ id: n.id, x: n.position.x, y: n.position.y, width: 100, height: 60 }))

        // Grouped where CanvasView groups; the other operations notify once on their own.
        if (operation.op === 'relocate') {
          history.beginGroup()
          workspace.relocate(level, workspace.root, new Set(chosen(operation.picks).map((n) => n.id)), operation.origin)
          history.endGroup()
        } else if (operation.op === 'align' || operation.op === 'distribute') {
          const selected = boxes(operation.picks)
          history.beginGroup()
          level.moveNodes(operation.op === 'align' ? align(selected, operation.mode) : distribute(selected, operation.axis))
          history.endGroup()
        } else if (operation.op === 'transform') {
          workspace.transformResource(nodes[0].resourceId, operation.target)
        } else if (operation.op === 'removeSideChannel') {
          if (operation.log) workspace.removeLogChannel(log.id)
          else workspace.removeException(exception.id)
        } else {
          owner.removePortPlacements([shown[0].id])
        }

        // A no-op records nothing; otherwise exactly one step was added.
        const changed = workspace.capture() !== before
        expect(history.canUndo).toBe(changed)
        history.undo()
        expect(workspace.capture()).toBe(before)
        expect(history.canUndo).toBe(false)
      }),
      { numRuns: 100 },
    )
  })
})
