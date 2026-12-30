import type { ChartLayout } from './types'

type P = { x: number; y: number }
type Box = { x: number; y: number; width: number; height: number }

// Does the segment a-b pass through the open interior of the box? (Liang-Barsky clip.)
function hits(a: P, b: P, r: Box): boolean {
  let t0 = 0
  let t1 = 1
  const d = { x: b.x - a.x, y: b.y - a.y }
  for (const [p, q] of [[-d.x, a.x - r.x], [d.x, r.x + r.width - a.x], [-d.y, a.y - r.y], [d.y, r.y + r.height - a.y]] as const) {
    if (p === 0) { if (q <= 0) return false; continue }
    const t = q / p
    if (p < 0) { if (t > t1) return false; t0 = Math.max(t0, t) } else { if (t < t0) return false; t1 = Math.min(t1, t) }
  }
  return t1 - t0 > 1e-6
}

/** Does the route run through the inside of any of the boxes (each grown by margin px)? */
export function routeCrosses(points: readonly P[], boxes: readonly Box[], margin = 0): boolean {
  const grown = boxes.map((n) => ({ x: n.x - margin, y: n.y - margin, width: n.width + 2 * margin, height: n.height + 2 * margin }))
  return points.some((p, i) => i > 0 && grown.some((n) => hits(points[i - 1], p, n)))
}

/** Links whose route runs through a node that is neither of its ends. */
export function linksThroughOtherNodes(layout: ChartLayout, margin = 0): number {
  return layout.edges.filter((e) => routeCrosses(e.points, layout.nodes.filter((n) => n.id !== e.from && n.id !== e.to), margin)).length
}
