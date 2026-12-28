import { MarkerType, type Edge, type Node } from '@xyflow/react'
import type { ComponentDefinition } from '../domain/ComponentDefinition'
import type { Diagram } from '../domain/Diagram'
import type { Link } from '../domain/Link'
import { SIDE_PORTS } from '../domain/ResourceKinds'
import type { LayoutResult } from '../layout/LayoutGraph'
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
  ]
}
export function toEdges(diagram: Diagram): Edge[] {
  const dashed = new Set(diagram.links.filter((l) => isPortless(diagram, l)).map((l) => l.id))
  const edges = diagram.links.map((l) => ({
    id: l.id,
    source: l.sourceId,
    target: l.targetId,
    // Port ids double as the Handle ids rendered by the nodes, including side ids like 'right'.
    sourceHandle: l.sourcePortId,
    targetHandle: l.targetPortId,
    type: 'link',
    // Marker size scales with the 3px edge stroke, so the default 12.5 would be oversized.
    markerEnd: { type: MarkerType.ArrowClosed, width: 9, height: 9 },
  }))
  // Display only: the stored links are untouched.
  const merged = mergeGroups(edges)
  return edges.map((e) => ({ ...e, data: { merged: merged.has(e.id), dashed: dashed.has(e.id) } }))
}
