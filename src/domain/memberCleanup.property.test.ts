import fc from 'fast-check'
import { describe, it, expect } from 'vitest'
import { History } from './History'
import { Navigator } from './Navigator'
import type { ResourceKind } from './ResourceKinds'
import { CounterIds } from './testing/workspaceArbitrary'
import { Workspace } from './Workspace'

const KINDS: ResourceKind[] = ['directory', 'directory', 'library', 'library', 'artifact', 'artifact', 'artifact', 'component', 'component', 'component']
const memberPicks = fc.array(fc.array(fc.nat({ max: KINDS.length - 1 }), { maxLength: 8 }), { minLength: KINDS.length, maxLength: KINDS.length })

describe('Member cleanup', () => {
  // Feature: feature-batch-1, Property 23: Member cleanup
  // **Validates: Requirements 38.4, 39.2, 39.3**
  it('Property 23: deleting a Resource removes its id from every Directory and Library in one undo step', () => {
    fc.assert(
      fc.property(memberPicks, fc.boolean(), fc.nat({ max: 1000 }), (picks, byPlacement, victimPick) => {
        const workspace = Workspace.empty(new CounterIds())
        const type = workspace.addType('T')
        const root = workspace.root
        const created = KINDS.map((kind, i) =>
          workspace.createPlacedResource(root, { kind, name: `r${i}`, typeId: kind === 'artifact' ? type.id : undefined }, { x: i, y: i }),
        )
        const ids = created.map((p) => p.resourceId)
        // Invalid candidates (wrong kind, cycles, self) are skipped, which leaves the allow-list and cycle rules to filter.
        ids.forEach((id, i) => {
          try {
            workspace.setMembers(id, picks[i].map((n) => ids[n]))
          } catch {
            /* rejected candidate */
          }
        })
        const history = new History(workspace, new Navigator(workspace), undefined)
        history.start()
        const before = workspace.capture()
        const owners = () => workspace.resources.all.filter((r) => r.members !== null)
        const membersBefore = new Map(owners().map((r) => [r.id, [...(r.members ?? [])]]))
        const victim = created[victimPick % created.length]
        if (byPlacement) root.removePlacement(victim.id)
        else workspace.removeResource(victim.resourceId)
        const remaining = new Set(workspace.resources.all.map((r) => r.id))
        fc.pre(remaining.size < ids.length)
        owners().forEach((r) => {
          const members = r.members ?? []
          expect(members.every((m) => remaining.has(m))).toBe(true)
          expect(members).toEqual((membersBefore.get(r.id) ?? []).filter((m) => remaining.has(m)))
          if (r.kind === 'library') expect(members.every((m) => workspace.resources.get(m)?.kind === 'component')).toBe(true)
        })
        history.undo()
        expect(workspace.capture()).toBe(before)
      }),
      { numRuns: 100 },
    )
  })
})
