import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { CounterIds, positionArb } from './testing/workspaceArbitrary'
import { SHAPE_KINDS } from './Shape'
import { Workspace } from './Workspace'

// Feature: feature-batch-1, Property 14: Bring up one level
// **Validates: Requirements 30.1, 30.2**
describe('relocate to the parent Level', () => {
  const scenarioArb = fc.record({
    placements: fc.array(fc.record({ name: fc.string(), position: positionArb }), { minLength: 0, maxLength: 6 }),
    // Links cannot end on a frame.
    shapes: fc.array(fc.record({ kind: fc.constantFrom(...SHAPE_KINDS.filter((k) => k !== 'frame')), position: positionArb }), { maxLength: 3 }),
    links: fc.array(fc.tuple(fc.nat({ max: 100 }), fc.nat({ max: 100 })), { maxLength: 10 }),
    selected: fc.array(fc.boolean(), { minLength: 9, maxLength: 9 }),
    origin: positionArb,
  })

  it('keeps Resources, moves exactly the selection and drops only the Links that cross', () => {
    fc.assert(
      fc.property(scenarioArb, ({ placements, shapes, links, selected, origin }) => {
        const workspace = Workspace.empty(new CounterIds())
        const parent = workspace.root
        const owner = workspace.createPlacedResource(parent, { kind: 'component', name: '' }, { x: 0, y: 0 })
        const child = workspace.resources.get(owner.resourceId)!.definition!.diagram
        const nodes = [
          ...placements.map((p) => workspace.createPlacedResource(child, { kind: 'user', name: p.name }, p.position)),
          ...shapes.map((s) => child.addShape(s.kind, '', s.position)),
        ]
        if (nodes.length >= 2) {
          for (const [a, b] of links) {
            const source = nodes[a % nodes.length]
            const target = nodes[b % nodes.length]
            if (source !== target) child.addLink(source.id, target.id, 'right', 'left')
          }
        }
        const chosen = new Set(nodes.filter((_, i) => selected[i]).map((n) => n.id))
        const chosenPlacements = child.placements.filter((p) => chosen.has(p.id))
        const chosenCount = chosenPlacements.length + child.shapes.filter((s) => chosen.has(s.id)).length
        const crossing = child.links.filter((l) => chosen.has(l.sourceId) !== chosen.has(l.targetId)).length
        const inside = child.links.filter((l) => chosen.has(l.sourceId) && chosen.has(l.targetId)).length
        const parentBefore = parent.placements.length + parent.shapes.length
        const childBefore = child.placements.length + child.shapes.length
        const parentLinksBefore = parent.links.length
        const before = workspace.capture()

        const { moved, droppedLinks } = workspace.relocate(child, parent, chosen, origin)

        expect(moved.map((p) => p.resourceId).sort()).toEqual(chosenPlacements.map((p) => p.resourceId).sort())
        expect(parent.placements.length + parent.shapes.length).toBe(parentBefore + chosenCount)
        expect(child.placements.length + child.shapes.length).toBe(childBefore - chosenCount)
        expect(droppedLinks).toBe(crossing)
        expect(parent.links.length).toBe(parentLinksBefore + inside)

        // Undo restores the pre-move state.
        workspace.replaceContent(before)
        expect(workspace.capture()).toBe(before)
      }),
      { numRuns: 100 },
    )
  })
})
