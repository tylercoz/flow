import type { ComponentDefinition } from '../domain/ComponentDefinition'
import type { Diagram } from '../domain/Diagram'
// A port of the open component that several links end on is drawn once per link, so the lines do not converge on one
// node. The first link keeps the port's own node and each later one gets a copy. Display only: the model has one node.
export type PortCopies = {
  // The node each link's target end is drawn on, for the links whose end moved to a copy.
  targetOf: ReadonlyMap<string, string>
  copies: readonly { id: string; of: string }[]
}
export function portCopies(diagram: Diagram, owner: ComponentDefinition | null): PortCopies {
  const portNodes = new Set((owner?.portPlacements ?? []).map((n) => n.id))
  const seen = new Map<string, number>()
  const targetOf = new Map<string, string>()
  const copies: { id: string; of: string }[] = []
  for (const link of diagram.links) {
    if (!portNodes.has(link.targetId)) continue
    const index = seen.get(link.targetId) ?? 0
    seen.set(link.targetId, index + 1)
    if (index === 0) continue
    const id = `${link.targetId}#${index}`
    targetOf.set(link.id, id)
    copies.push({ id, of: link.targetId })
  }
  return { targetOf, copies }
}
