import { MarkerType, type Edge, type Node } from '@xyflow/react'
import type { ComponentDefinition } from '../domain/ComponentDefinition'
import type { Diagram } from '../domain/Diagram'
import type { Link } from '../domain/Link'
import { SIDE_PORTS } from '../domain/ResourceKinds'
import type { Box, LayoutResult } from '../layout/LayoutGraph'
import { portCopies } from '../layout/PortCopies'
import { mergeGroups } from './LinkMerger'
// A port-less link ends on a component's side handle instead of one of its ports.
export function isPortless(diagram: Diagram, link: Link): boolean {
  const onSide = (nodeId: string, portId: string) => !!diagram.resourceOf(nodeId)?.definition && (SIDE_PORTS as readonly string[]).includes(portId)
  return onSide(link.sourceId, link.sourcePortId) || onSide(link.targetId, link.targetPortId)
}
// Ids are shared with the domain so React Flow events map straight back to model objects. Positions come from the
// layout; a node it has not placed yet waits at the origin, hidden.
export function toNodes(diagram: Diagram, owner: ComponentDefinition | null, layout: LayoutResult | undefined): Node[] {
  const make = (id: string, type: 'placement' | 'shape' | 'port', extra: Partial<Node> = {}): Node => {
    const box = layout?.get(id)
    return {
      id,
      type,
      position: { x: box?.x ?? 0, y: box?.y ?? 0 },
      className: box ? undefined : 'unplaced',
      data: {},
      ...extra,
    }
  }
  const frameStyle = (id: string) => {
    const box = layout?.get(id)
    // Behind every other node, so a frame never hides what it encloses.
    return { zIndex: -1001, ...(box && { style: { width: box.width, height: box.height } }) }
  }
  return [
    ...diagram.placements.map((p) => make(p.id, 'placement')),
    ...diagram.shapes.map((s) => make(s.id, 'shape', s.kind === 'frame' ? frameStyle(s.id) : {})),
    ...(owner?.portPlacements ?? []).map((n) => make(n.id, 'port')),
    // A copy shows the same port as its original, so the node reads it through `portNodeId`.
    ...portCopies(diagram, owner).copies.map((c) => make(c.id, 'port', { data: { portNodeId: c.of } })),
  ]
}
type Side = (typeof SIDE_PORTS)[number]
const isSide = (handleId: string): handleId is Side => (SIDE_PORTS as readonly string[]).includes(handleId)
// The compiler gives every link right-to-left sides, which suits a link that runs forward. One that runs back, or
// between nodes of the same layer, would cross both nodes, so it leaves and enters on the sides that face each other:
// a link back to an earlier layer loops under both nodes, and one within a layer joins the sides that face.
// The target's box lies wholly left of the source's.
const isBack = (from: Box | undefined, to: Box | undefined): boolean => !!from && !!to && to.x + to.width <= from.x
export function sidesFor(from: Box | undefined, to: Box | undefined): { source: Side; target: Side } | null {
  if (!from || !to || to.x >= from.x + from.width) return null
  if (isBack(from, to)) return { source: 'bottom', target: 'bottom' }
  return to.y < from.y ? { source: 'top', target: 'bottom' } : { source: 'bottom', target: 'top' }
}
// A back link's lane must lie under every node it passes, and its two vertical runs beside every node in the column of
// its ends, not only beside its own two nodes.
function laneBounds(layout: LayoutResult, from: Box, to: Box) {
  const [sx, tx] = [from.x + from.width, to.x]
  let [bottom, right, left] = [-Infinity, sx, tx]
  for (const b of layout.values()) {
    if (b.x < sx && b.x + b.width > tx) bottom = Math.max(bottom, b.y + b.height)
    // A frame that holds an end is not an obstacle.
    const holds = (n: Box) => b.x <= n.x && b.y <= n.y && b.x + b.width >= n.x + n.width && b.y + b.height >= n.y + n.height
    if (holds(from) || holds(to)) continue
    if (b.x < sx && b.x + b.width >= sx) right = Math.max(right, b.x + b.width)
    if (b.x <= tx && b.x + b.width > tx) left = Math.min(left, b.x)
  }
  return { bottom, right, left }
}
export function toEdges(diagram: Diagram, owner: ComponentDefinition | null = null, layout?: LayoutResult): Edge[] {
  const { targetOf } = portCopies(diagram, owner)
  const dashed = new Set(diagram.links.filter((l) => isPortless(diagram, l)).map((l) => l.id))
  // Port back links get a lane each, numbered in link order, so their runs under the nodes never overlap.
  const lanes = new Map<string, { lane: number; bottom: number }>()
  const edges = diagram.links.map((l) => {
    const target = targetOf.get(l.id) ?? l.targetId
    const [from, to] = [layout?.get(l.sourceId), layout?.get(target)]
    const sides = sidesFor(from, to)
    const back = isBack(from, to)
    if (back && !isPortless(diagram, l)) lanes.set(l.id, { lane: lanes.size, ...laneBounds(layout!, from!, to!) })
    return {
      id: l.id,
      source: l.sourceId,
      target,
      // Port ids double as the Handle ids rendered by the nodes, including side ids like 'right'. Only a side handle can move.
      sourceHandle: sides && isSide(l.sourcePortId) ? sides.source : l.sourcePortId,
      targetHandle: sides && isSide(l.targetPortId) ? sides.target : l.targetPortId,
      type: 'link',
      // Marker size scales with the 3px edge stroke, so the default 12.5 would be oversized.
      markerEnd: { type: MarkerType.ArrowClosed, width: 9, height: 9, ...(back && { color: 'var(--backlink)' }) },
      back,
      // ELK's own route, for a link that runs forward between ports; the others are drawn from their sides.
      route: sides ? undefined : layout?.routes?.get(l.id),
    }
  })
  // Display only: the stored links are untouched.
  const merged = mergeGroups(edges)
  return edges.map(({ back, route, ...e }) => ({ ...e, data: { route, merged: merged.has(e.id), dashed: dashed.has(e.id), back, backLane: lanes.get(e.id) } }))
}
