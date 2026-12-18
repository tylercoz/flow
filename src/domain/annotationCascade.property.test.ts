import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ANNOTATION_KINDS } from './Annotation'
import { History } from './History'
import { Navigator } from './Navigator'
import { buildWorkspace, commandsArb } from './testing/workspaceArbitrary'

const pick = fc.nat({ max: 1000 })
const deletionArb = fc.record({
  kind: fc.constantFrom('resource' as const, 'placement' as const, 'diagram' as const),
  index: pick,
})

// Feature: feature-batch-1, Property 18: Annotation cascade
describe('Property 18: Annotation cascade', () => {
  // **Validates: Requirements 33.4**
  it('leaves no annotation on a deleted target, keeps the rest, and one undo restores them', () => {
    fc.assert(
      fc.property(commandsArb, fc.array(fc.record({ pick, onPlacement: fc.boolean(), kind: fc.constantFrom(...ANNOTATION_KINDS) }), { maxLength: 20 }), deletionArb, (commands, specs, deletion) => {
        const workspace = buildWorkspace(commands)
        const placements = workspace.allDiagrams().flatMap((d) => d.placements)
        fc.pre(workspace.resources.all.length > 0)
        for (const s of specs) {
          const onPlacement = s.onPlacement && placements.length > 0
          const targetId = onPlacement ? placements[s.pick % placements.length].id : workspace.resources.all[s.pick % workspace.resources.all.length].id
          workspace.addAnnotation({ kind: s.kind, text: 'n', targetId, targetKind: onPlacement ? 'placement' : 'resource' })
        }
        const history = new History(workspace, new Navigator(workspace))
        history.start()
        const before = workspace.capture()
        const annotationsBefore = workspace.annotations.map((a) => ({ ...a }))

        if (deletion.kind === 'resource') {
          workspace.removeResource(workspace.resources.all[deletion.index % workspace.resources.all.length].id)
        } else if (deletion.kind === 'placement') {
          fc.pre(placements.length > 0)
          const doomed = placements[deletion.index % placements.length]
          workspace.allDiagrams().find((d) => d.placement(doomed.id))!.removePlacement(doomed.id)
        } else {
          fc.pre(workspace.diagrams.length > 1)
          workspace.removeDiagram(workspace.diagrams[deletion.index % workspace.diagrams.length].diagram.id)
        }

        const livePlacements = new Set(workspace.allDiagrams().flatMap((d) => d.placements.map((p) => p.id)))
        const exists = (a: { targetId: string; targetKind: string }) =>
          a.targetKind === 'resource' ? !!workspace.resources.get(a.targetId) : livePlacements.has(a.targetId)
        expect(workspace.annotations.every(exists)).toBe(true)
        expect(workspace.annotations).toEqual(annotationsBefore.filter(exists))

        history.undo()
        expect(workspace.capture()).toBe(before)
        expect(workspace.annotations).toEqual(annotationsBefore)
      }),
      { numRuns: 100 },
    )
  })
})
