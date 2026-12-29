import type { ComponentDefinition } from '../domain/ComponentDefinition'
import type { Diagram } from '../domain/Diagram'
import type { Size } from '../domain/NodeBounds'
import type { PortRole } from '../domain/Port'
import type { LayoutGraph, LayoutNode, LayoutPort } from './LayoutGraph'
import type { HandleSpot, SizeSource } from './NodeSizes'
import { portCopies } from './PortCopies'
// Feeds enter the component from the left; what the component hands out leaves on the right.
const LAYER: Partial<Record<PortRole, 'first' | 'last'>> = {
  input: 'first',
  environment: 'first',
  configuration: 'first',
  output: 'last',
  exception: 'last',
  log: 'last',
}
const SIDE: Record<HandleSpot['side'], LayoutPort['side']> = { left: 'WEST', right: 'EAST', top: 'NORTH', bottom: 'SOUTH' }
// Must match `.link-label` in index.css: 0.85 × 14px monospace text, 5px × 10px padding and a 1px border.
const LABEL_CHAR_WIDTH = 7.2
const LABEL_EXTRA_WIDTH = 22
const LABEL_HEIGHT = 24
// Labels are portalled outside React Flow's node measuring, and the font is monospace, so the size is computed from
// the text rather than measured.
export function labelSize(name: string): Size | null {
  return name ? { width: Math.ceil(name.length * LABEL_CHAR_WIDTH) + LABEL_EXTRA_WIDTH, height: LABEL_HEIGHT } : null
}
// Turns one Diagram into what a layout algorithm needs. Nodes keep the diagram's order, which the algorithm uses to
// break ties, so the same diagram always lays out the same way.
export class LayoutGraphBuilder {
  private readonly sizes: SizeSource
  constructor(sizes: SizeSource) {
    this.sizes = sizes
  }
  // `owner` is the component whose Level this is, or null for a top-level diagram.
  build(diagram: Diagram, owner: ComponentDefinition | null): LayoutGraph {
    const byId = new Map<string, LayoutNode>()
    const add = (node: LayoutNode): void => void byId.set(node.id, node)
    for (const p of diagram.placements) add({ id: p.id, kind: 'placement', size: this.sizes.sizeOf(p.id, 'placement'), layer: null, children: [] })
    for (const s of diagram.shapes) add({ id: s.id, kind: s.kind, size: this.sizes.sizeOf(s.id, s.kind), layer: null, children: [] })
    for (const n of owner?.portPlacements ?? []) {
      const role = owner?.portRole(n.id)
      add({ id: n.id, kind: 'port', size: this.sizes.sizeOf(n.id, 'port'), layer: (role && LAYER[role]) || null, children: [] })
    }
    const { targetOf, copies } = portCopies(diagram, owner)
    for (const c of copies) add({ ...byId.get(c.of)!, id: c.id })
    const inFrame = new Set<string>()
    for (const s of diagram.shapes) {
      for (const m of s.members) {
        const member = byId.get(m)
        if (!member || inFrame.has(m)) continue
        inFrame.add(m)
        byId.get(s.id)?.children.push(member)
      }
    }
    const nodes = [...byId.values()].filter((n) => !inFrame.has(n.id))
    // A link attaches to its handle's spot, so ELK routes it from the row it is drawn on. A side handle that sidesFor
    // moves after layout is drawn without ELK's route, so the spot it was given here does no harm.
    const portOf = (nodeId: string, handleId: string, type: HandleSpot['type']): string => {
      const node = byId.get(nodeId)
      const spot = node && this.sizes.handlesOf(nodeId).find((h) => h.id === handleId && h.type === type)
      if (!node || !spot) return nodeId
      const id = `${nodeId}|${type}|${handleId}`
      if (!node.ports?.some((p) => p.id === id)) (node.ports ??= []).push({ id, side: SIDE[spot.side], x: spot.x, y: spot.y })
      return id
    }
    const edges = diagram.links.map((l) => ({
      id: l.id,
      source: portOf(l.sourceId, l.sourcePortId, 'source'),
      target: portOf(targetOf.get(l.id) ?? l.targetId, l.targetPortId, 'target'),
      label: labelSize(l.name),
    }))
    return { nodes, edges }
  }
}
