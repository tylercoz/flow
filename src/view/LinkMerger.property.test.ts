// Feature: feature-batch-1, Property 24: Link merging
// **Validates: Requirements 41.1, 41.2**
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { Workspace } from '../domain/Workspace'
import { toEdges } from './DiagramProjector'
import { mergeGroups } from './LinkMerger'

// Reference model: an edge is merged when another edge shares its target node and handle.
function expectedMerged(edges: readonly { id: string; target: string; targetHandle?: string | null }[]): Set<string> {
  const count = (t: string, h: string | null | undefined) => edges.filter((e) => e.target === t && (e.targetHandle ?? null) === (h ?? null)).length
  return new Set(edges.filter((e) => count(e.target, e.targetHandle) >= 2).map((e) => e.id))
}

describe('Property 24: Link merging', () => {
  it('mergeGroups marks an edge exactly when another edge shares its target and handle', () => {
    const edge = fc.record({
      target: fc.constantFrom('n1', 'n2', 'n3'),
      targetHandle: fc.option(fc.constantFrom('a', 'b'), { nil: undefined }),
    })
    fc.assert(
      fc.property(fc.array(edge, { maxLength: 15 }), (list) => {
        const edges = list.map((e, i) => ({ ...e, id: `e${i}` }))
        expect(mergeGroups(edges)).toEqual(expectedMerged(edges))
      }),
      { numRuns: 100 },
    )
  })

  it('toEdges flags match the reference and leave the stored links unchanged', () => {
    const handles = ['left', 'right', 'top', 'bottom'] as const
    const link = fc.record({
      source: fc.nat(2),
      target: fc.nat(1),
      handle: fc.constantFrom(...handles),
    })
    fc.assert(
      fc.property(fc.array(link, { maxLength: 12 }), (specs) => {
        const workspace = Workspace.empty({ next: () => crypto.randomUUID() })
        const diagram = workspace.root
        const users = [0, 1, 2].map((i) => workspace.createPlacedResource(diagram, { kind: 'user', name: `U${i}` }, { x: 0, y: 0 }))
        const dbs = [0, 1].map((i) => workspace.createPlacedResource(diagram, { kind: 'database', name: `D${i}` }, { x: 0, y: 0 }))
        for (const s of specs) diagram.addLink(users[s.source].id, dbs[s.target].id, 'right', s.handle)
        const snapshot = () =>
          diagram.links.map((l) => ({
            id: l.id,
            sourceId: l.sourceId,
            targetId: l.targetId,
            sourcePortId: l.sourcePortId,
            targetPortId: l.targetPortId,
            name: l.name,
            waypoints: l.waypoints.map((p) => ({ ...p })),
          }))
        const before = snapshot()
        const edges = toEdges(diagram)
        const expected = expectedMerged(edges)
        expect(edges.filter((e) => e.data?.merged).map((e) => e.id).sort()).toEqual([...expected].sort())
        expect(snapshot()).toEqual(before)
      }),
      { numRuns: 100 },
    )
  })
})
