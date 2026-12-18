import type { Node } from '@xyflow/react'
import type { Size } from '../domain/NodeBounds'
import { NODE_SIZE } from './nodeSize'

/** A Frame's size before the user resizes it, large enough to enclose a few nodes. */
export const FRAME_SIZE: Size = { width: 320, height: 200 }

/** Ids that must move with the Frame: its members, and the members of any Frame among them. */
export function frameMemberIds(frameId: string, membersOf: (id: string) => readonly string[]): Set<string> {
  const found = new Set<string>()
  const pending = [frameId]
  while (pending.length) {
    for (const id of membersOf(pending.pop()!)) {
      // The visited check also stops a stale, cyclic membership from looping.
      if (id === frameId || found.has(id)) continue
      found.add(id)
      pending.push(id)
    }
  }
  return found
}

/** Measured size from React Flow, else the stored size, else the default; `override` wins for a node being resized. */
export function sizeLookup(nodes: readonly Node[], stored: (id: string) => Size | undefined, fallback: (id: string) => Size, override?: { id: string; size: Size }) {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  return (id: string): Size => {
    if (override?.id === id) return override.size
    const m = byId.get(id)?.measured
    if (m?.width && m.height) return { width: m.width, height: m.height }
    return stored(id) ?? fallback(id)
  }
}

export const defaultSizeOf = (isFrame: boolean): Size => (isFrame ? FRAME_SIZE : NODE_SIZE)
