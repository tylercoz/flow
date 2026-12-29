import type { Diagram } from '../domain/Diagram'
import type { Position } from '../domain/NodeBounds'

// Mirrors the view's default node height; persistence cannot import the view.
const DEFAULT_NODE_HEIGHT = 100
const GAP = 40

// A point below every node of the Level, so imported components never overlap existing ones.
export function freeOrigin(diagram: Diagram): Position {
  const nodes = [...diagram.placements, ...diagram.shapes]
  if (nodes.length === 0) return { x: 0, y: 0 }
  const bottom = Math.max(...nodes.map((n) => n.position.y + (n.size?.height ?? DEFAULT_NODE_HEIGHT)))
  const left = Math.min(...nodes.map((n) => n.position.x))
  return { x: left, y: bottom + GAP }
}
