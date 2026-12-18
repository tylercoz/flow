interface Endpoint {
  id: string
  target: string
  targetHandle?: string | null
}
// Ids of the edges that share a target node and handle with at least one other edge.
export function mergeGroups(edges: readonly Endpoint[]): Set<string> {
  const groups = new Map<string, string[]>()
  for (const e of edges) {
    // JSON keeps ids containing any separator character from colliding.
    const key = JSON.stringify([e.target, e.targetHandle ?? null])
    groups.set(key, [...(groups.get(key) ?? []), e.id])
  }
  return new Set([...groups.values()].filter((ids) => ids.length >= 2).flat())
}
