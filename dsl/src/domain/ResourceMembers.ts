import { DomainError } from './DomainError'
import { MEMBER_KINDS, type ResourceKind } from './ResourceKinds'
// What the check needs to know about a Resource, so the serializer can run it on stored data too.
export type MemberLookup = (id: string) => { readonly kind: ResourceKind; readonly members: readonly string[] | null } | undefined
export const ResourceMembers = {
  // Order is kept; a repeated id keeps its first position.
  dedupe: (ids: readonly string[]): string[] => [...new Set(ids)],
  // Throws before anything is mutated. A directory may not contain itself, directly or through other directories.
  check(ownerId: string, ownerKind: ResourceKind, ids: readonly string[], lookup: MemberLookup): void {
    const allowed = MEMBER_KINDS[ownerKind]
    if (!allowed) throw new DomainError('INVALID_MEMBER', `A ${ownerKind} resource cannot have members.`)
    for (const id of ids) {
      const member = lookup(id)
      if (!member) throw new DomainError('INVALID_MEMBER', 'The member no longer exists.')
      if (!allowed.includes(member.kind)) throw new DomainError('INVALID_MEMBER', `A ${ownerKind} cannot hold a ${member.kind}.`)
    }
    // Directories are the only kind that can nest, so a cycle needs a path back to the owner through them.
    const seen = new Set<string>()
    const stack = [...ids]
    while (stack.length > 0) {
      const id = stack.pop() as string
      if (id === ownerId) throw new DomainError('MEMBER_CYCLE', 'A directory cannot contain itself.')
      if (seen.has(id)) continue
      seen.add(id)
      const member = lookup(id)
      if (member?.kind === 'directory') stack.push(...(member.members ?? []))
    }
  },
}
