import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { DomainError } from './DomainError'
import { MEMBER_KINDS, type ResourceKind } from './ResourceKinds'
import { Workspace } from './Workspace'
import { CounterIds } from './testing/workspaceArbitrary'

const MISSING = 'missing-resource'

describe('member cycles property', () => {
  // Feature: feature-batch-1, Property 22: Member cycles
  // **Validates: Requirements 38.3**
  it('setMembers throws exactly when a member is missing, of a disallowed kind, or closes a directory cycle', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 5 }),
        fc.integer({ min: 0, max: 3 }),
        // Indexes into the resource pool; the last index past the pool is a missing id.
        fc.array(fc.record({ owner: fc.nat({ max: 100 }), members: fc.array(fc.nat({ max: 100 }), { maxLength: 6 }) }), { maxLength: 10 }),
        (dirCount, libCount, calls) => {
          const workspace = Workspace.empty(new CounterIds())
          if (workspace.types.length === 0) workspace.addType('T')
          const typeId = workspace.types[0].id
          const kinds: ResourceKind[] = [
            ...Array<ResourceKind>(dirCount).fill('directory'),
            ...Array<ResourceKind>(libCount).fill('library'),
            'artifact',
            'artifact',
            'component',
            'user',
          ]
          const ids = kinds.map(
            (kind, i) =>
              workspace.resources.get(
                workspace.createPlacedResource(workspace.root, { kind, name: `r${i}`, typeId: kind === 'artifact' ? typeId : undefined }, { x: i, y: 0 }).resourceId,
              )!.id,
          )
          const kindOf = new Map(ids.map((id, i) => [id, kinds[i]]))
          const model = new Map<string, string[]>(ids.filter((id) => MEMBER_KINDS[kindOf.get(id)!]).map((id) => [id, []]))
          const pool = [...ids, MISSING]
          const containers = ids.filter((id) => model.has(id))

          const reaches = (from: readonly string[], target: string): boolean => {
            const seen = new Set<string>()
            const stack = [...from]
            while (stack.length > 0) {
              const id = stack.pop()!
              if (id === target) return true
              if (seen.has(id)) continue
              seen.add(id)
              if (kindOf.get(id) === 'directory') stack.push(...model.get(id)!)
            }
            return false
          }

          for (const call of calls) {
            const owner = containers[call.owner % containers.length]
            const members = call.members.map((m) => pool[m % pool.length])
            const allowed = MEMBER_KINDS[kindOf.get(owner)!]!
            const invalid = members.some((m) => !kindOf.has(m) || !allowed.includes(kindOf.get(m)!))
            const cycle = !invalid && kindOf.get(owner) === 'directory' && reaches(members, owner)
            const before = workspace.capture()

            let error: unknown = null
            try {
              workspace.setMembers(owner, members)
            } catch (e) {
              error = e
            }

            if (invalid || cycle) {
              expect(error).toBeInstanceOf(DomainError)
              expect((error as DomainError).code).toBe(invalid ? 'INVALID_MEMBER' : 'MEMBER_CYCLE')
              expect(workspace.capture()).toBe(before)
            } else {
              expect(error).toBeNull()
              const unique = [...new Set(members)]
              model.set(owner, unique)
              expect(workspace.resources.get(owner)!.members).toEqual(unique)
            }
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
