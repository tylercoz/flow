import type { Position } from './NodeBounds'

export type NodeBox = { id: string; x: number; y: number; width: number; height: number }
// centreH puts the centres on one vertical line (same x centre); centreV puts them on one horizontal line.
export type AlignMode = 'left' | 'right' | 'top' | 'bottom' | 'centreH' | 'centreV'
export type Axis = 'x' | 'y'

export function align(nodes: readonly NodeBox[], mode: AlignMode): Map<string, Position> {
  const out = new Map<string, Position>()
  if (nodes.length === 0) return out
  const min = (f: (n: NodeBox) => number) => Math.min(...nodes.map(f))
  const max = (f: (n: NodeBox) => number) => Math.max(...nodes.map(f))
  const centreX = (min((n) => n.x) + max((n) => n.x + n.width)) / 2
  const centreY = (min((n) => n.y) + max((n) => n.y + n.height)) / 2
  for (const n of nodes) {
    const p = { x: n.x, y: n.y }
    if (mode === 'left') p.x = min((m) => m.x)
    else if (mode === 'right') p.x = max((m) => m.x + m.width) - n.width
    else if (mode === 'top') p.y = min((m) => m.y)
    else if (mode === 'bottom') p.y = max((m) => m.y + m.height) - n.height
    else if (mode === 'centreH') p.x = centreX - n.width / 2
    else p.y = centreY - n.height / 2
    out.set(n.id, p)
  }
  return out
}

// The outermost nodes stay put; the others are spaced so every gap between neighbours is equal.
export function distribute(nodes: readonly NodeBox[], axis: Axis): Map<string, Position> {
  const out = new Map<string, Position>(nodes.map((n) => [n.id, { x: n.x, y: n.y }]))
  if (nodes.length < 3) return out
  const start = (n: NodeBox) => (axis === 'x' ? n.x : n.y)
  const size = (n: NodeBox) => (axis === 'x' ? n.width : n.height)
  const sorted = [...nodes].sort((a, b) => start(a) - start(b))
  const last = sorted[sorted.length - 1]
  const span = start(last) + size(last) - start(sorted[0])
  const gap = (span - sorted.reduce((sum, n) => sum + size(n), 0)) / (sorted.length - 1)
  let cursor = start(sorted[0])
  for (const n of sorted) {
    out.get(n.id)![axis] = cursor
    cursor += size(n) + gap
  }
  return out
}

// Snaps the centre, not the corner, so nodes of different sizes line up on the grid.
export function snapCentre(node: NodeBox, grid: number): Position {
  const snap = (start: number, size: number) => Math.round((start + size / 2) / grid) * grid - size / 2
  return { x: snap(node.x, node.width), y: snap(node.y, node.height) }
}

export const FrameMembership = {
  membersAt(frame: NodeBox, nodes: readonly NodeBox[]): string[] {
    return nodes
      .filter((n) => {
        if (n.id === frame.id) return false
        const cx = n.x + n.width / 2
        const cy = n.y + n.height / 2
        return cx >= frame.x && cx <= frame.x + frame.width && cy >= frame.y && cy <= frame.y + frame.height
      })
      .map((n) => n.id)
  },
}
