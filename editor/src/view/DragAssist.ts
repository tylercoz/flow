import type { NodeBox } from '../domain/Geometry'
import type { Position } from '../domain/NodeBounds'

export type Guides = { vertical: number[]; horizontal: number[] }
export const NO_GUIDES: Guides = { vertical: [], horizontal: [] }

// Keeps the coordinate that moved further; a tie keeps x.
export function lockAxis(start: Position, current: Position): Position {
  return Math.abs(current.x - start.x) >= Math.abs(current.y - start.y) ? { x: current.x, y: start.y } : { x: start.x, y: current.y }
}

const anchors = (start: number, size: number) => [start, start + size / 2, start + size]

// Each guide is the coordinate of the other node's edge or centre that the moving node lines up with.
export function guides(moving: NodeBox, others: readonly NodeBox[], tolerance: number): Guides {
  const vertical = new Set<number>()
  const horizontal = new Set<number>()
  const collect = (found: Set<number>, mine: number[], theirs: number[]) => {
    for (const t of theirs) if (mine.some((m) => Math.abs(m - t) <= tolerance)) found.add(t)
  }
  for (const o of others) {
    if (o.id === moving.id) continue
    collect(vertical, anchors(moving.x, moving.width), anchors(o.x, o.width))
    collect(horizontal, anchors(moving.y, moving.height), anchors(o.y, o.height))
  }
  return { vertical: [...vertical], horizontal: [...horizontal] }
}
