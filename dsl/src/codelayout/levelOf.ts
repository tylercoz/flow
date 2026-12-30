import type { FactLink, FactList, FactNode } from '../facts/types'
import type { LevelInput } from './types'

/**
 * The level inside one container: its children as nodes, and every link lifted onto those children.
 * A link whose end lies deeper moves to the child that holds it; links with an end outside the container
 * or that fall onto one child are dropped. Links with the same ends and kind merge, adding their counts.
 * At the root, external nodes (no parent) count as its children.
 */
export function levelOf(list: FactList, container: string): LevelInput {
  const byId = new Map<string, FactNode>(list.nodes.map((n) => [n.id, n]))
  const isChild = (n: FactNode) => n.id !== container && (n.parent === container || (container === list.root && n.parent === null))
  const nodes = list.nodes.filter(isChild)
  const childIds = new Set(nodes.map((n) => n.id))

  const lift = (id: string): string | null => {
    for (let n = byId.get(id); n; n = n.parent === null ? undefined : byId.get(n.parent)) if (childIds.has(n.id)) return n.id
    return null
  }

  const merged = new Map<string, FactLink>()
  for (const l of list.links) {
    const from = lift(l.from)
    const to = lift(l.to)
    if (from === null || to === null || from === to) continue
    const key = JSON.stringify([from, to, l.kind])
    const prev = merged.get(key)
    if (!prev) {
      merged.set(key, { ...l, from, to, count: l.count ?? 1 })
      continue
    }
    // One proven link makes the pair proven.
    merged.set(key, { ...prev, certainty: prev.certainty === 'approximate' && l.certainty === 'approximate' ? 'approximate' : 'proven', count: (prev.count ?? 1) + (l.count ?? 1) })
  }
  return { nodes, links: [...merged.values()] }
}
