import { Position as RfPosition } from '@xyflow/react'
import type { Position } from '../domain/NodeBounds'
// A link loops under its nodes when both ends sit on a bottom handle (a back link, see sidesFor).
export function loopsUnder(source: RfPosition, target: RfPosition): boolean {
  return source === RfPosition.Bottom && target === RfPosition.Bottom
}
// Gap (px) between the lowest node and the first lane, and between lanes. A lane is tall enough for a label.
const LANE_DROP = 28
const LANE_GAP = 24
// How far (px) the line leaves the source port before it turns down, and how much further each later lane goes, so lanes never share a vertical run.
const STUB = 16
const STUB_STEP = 8
const RADIUS = 12
// Where merged links join: every merged link rises at this distance left of the target port.
const MERGE_DISTANCE = 24
export interface BackLinkInput {
  source: Position
  target: Position
  // Lowest bottom edge of the nodes the lane passes.
  bottom: number
  // Rightmost edge of the nodes in the source's column and leftmost of those in the target's, so the vertical runs clear a wider neighbour.
  right: number
  left: number
  lane: number
  merged: boolean
}
// A polyline with rounded corners; a corner's radius never exceeds half of either segment beside it.
export function roundedPath(points: Position[], radius: number): string {
  let d = `M ${points[0].x} ${points[0].y}`
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]]
    const [la, lc] = [Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(c.x - b.x, c.y - b.y)]
    const r = Math.min(radius, la / 2, lc / 2)
    const from = { x: b.x + ((a.x - b.x) / la) * r, y: b.y + ((a.y - b.y) / la) * r }
    const to = { x: b.x + ((c.x - b.x) / lc) * r, y: b.y + ((c.y - b.y) / lc) * r }
    d += ` L ${from.x} ${from.y} Q ${b.x} ${b.y} ${to.x} ${to.y}`
  }
  const last = points[points.length - 1]
  return `${d} L ${last.x} ${last.y}`
}
// ELK routes between node boxes, but the link starts and ends on a port's row. The first and last bend sit on the
// first and last run, so they take the rows' heights; every other bend stays where ELK put it, clear of the nodes.
export function routePoints(route: Position[], source: Position, target: Position): Position[] {
  const bends = route.slice(1, -1)
  const mid = (source.x + target.x) / 2
  const inner = bends.length >= 2 ? [{ x: bends[0].x, y: source.y }, ...bends.slice(1, -1), { x: bends[bends.length - 1].x, y: target.y }] : [{ x: mid, y: source.y }, { x: mid, y: target.y }]
  return [source, ...inner, target].filter((p, i, all) => i === 0 || Math.hypot(p.x - all[i - 1].x, p.y - all[i - 1].y) > 0.5)
}
export function routePath(route: Position[], source: Position, target: Position): string {
  return roundedPath(routePoints(route, source, target), RADIUS)
}
// The highest y the polyline reaches between x = from and x = to, so a label spanning them can sit clear above it.
// Rounded corners stay inside the polyline's bends, so the corners never rise above this. Null when no segment spans that range.
export function topOfLine(points: Position[], from: number, to: number): number | null {
  let top: number | null = null
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]]
    const [lo, hi] = [Math.max(from, Math.min(a.x, b.x)), Math.min(to, Math.max(a.x, b.x))]
    if (lo > hi) continue
    const yAt = (x: number) => (a.x === b.x ? Math.min(a.y, b.y) : a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x))
    const y = Math.min(yAt(lo), yAt(hi))
    top = top === null ? y : Math.min(top, y)
  }
  return top
}
// A back link between ports leaves the output on the right, drops below both nodes, runs left in its own lane, rises and enters the input from the left.
export function backLinkPath({ source, target, bottom, right, left, lane, merged }: BackLinkInput): { path: string; labelX: number; labelY: number } {
  const laneY = bottom + LANE_DROP + lane * LANE_GAP
  const out = Math.max(source.x, right) + STUB + lane * STUB_STEP
  const into = Math.min(target.x, left) - (merged ? MERGE_DISTANCE : MERGE_DISTANCE + lane * STUB_STEP)
  const points = [source, { x: out, y: source.y }, { x: out, y: laneY }, { x: into, y: laneY }, { x: into, y: target.y }, target]
  return { path: roundedPath(points, RADIUS), labelX: (out + into) / 2, labelY: laneY }
}
