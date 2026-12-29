import { MarkerType, type Edge, type Node } from '@xyflow/react'
import type { ComponentDefinition } from '../domain/ComponentDefinition'
import type { Diagram } from '../domain/Diagram'
import type { Link } from '../domain/Link'
import { SIDE_PORTS } from '../domain/ResourceKinds'
import { mergeGroups } from './LinkMerger'
// A port-less link ends on a component's side handle instead of one of its ports.
export function isPortless(diagram: Diagram, link: Link): boolean {
  const onSide = (nodeId: string, portId: string) =>
    !!diagram.resourceOf(nodeId)?.definition && (SIDE_PORTS as readonly string[]).includes(portId)
  return onSide(link.sourceId, link.sourcePortId) || onSide(link.targetId, link.targetPortId)
}

// Ids are shared with the domain so React Flow events map straight back to model objects.
// Nodes are flat (no parentId): a component's contents live on its own Level.
export function toNodes(diagram: Diagram, owner: ComponentDefinition | null = null): Node[] {
  const placements: Node[] = diagram.placements.map((p) => ({
    id: p.id,
    // Selects the PlacementNode registered in CanvasView's nodeTypes.
    type: 'placement',
    position: { x: p.position.x, y: p.position.y },
    // No width or height: a fixed node size cannot grow when ports are added, so React Flow always measures the
    // node from its content and PlacementNode applies the stored size as a minimum.
    // PlacementNode resolves its Resource itself, so nothing is copied here.
    data: {},
  }))
  const shapes: Node[] = diagram.shapes.map((s) => ({
    id: s.id,
    type: 'shape',
    position: { x: s.position.x, y: s.position.y },
    // Behind every other node, so a Frame never hides what it encloses. React Flow raises a selected node by 1000, so
    // at -1 a selected Frame covered its members and a press on one dragged the Frame instead.
    ...(s.kind === 'frame' ? { zIndex: -1001 } : {}),
    data: {},
  }))
  return [...placements, ...shapes, ...(owner ? toPortNodes(owner) : [])]
}
// Default slots for a port node the user has not moved: inputs and variables on the left, outputs on the right, one row per port.
const OUTPUT_COLUMN_X = 480
const PORT_ROW_HEIGHT = 72
function toPortNodes(owner: ComponentDefinition): Node[] {
  const entries = owner.configurationEntries()
  return owner.portPlacements.map((n) => {
    const role = owner.portRole(n.id)
    // Environment variables, configuration entries then local variables stack under the inputs, so no default slot overlaps.
    const envRows = owner.inputs.length
    const configRows = envRows + owner.environmentVariableIds.length
    const row =
      role === 'environment'
        ? envRows + owner.environmentVariableIds.indexOf(n.portId)
        : role === 'configuration'
          ? configRows + entries.findIndex((e) => e.id === n.portId)
          : role === 'local'
            ? configRows + entries.length + owner.localVariables.findIndex((v) => v.id === n.portId)
            : role === 'exception'
              ? owner.outputs.length + owner.exceptionIds.indexOf(n.portId)
              : role === 'log'
                ? owner.outputs.length + owner.exceptionIds.length + owner.logIds.indexOf(n.portId)
                : (role === 'input' ? owner.inputs : owner.outputs).findIndex((p) => p.id === n.portId)
    const onRight = role === 'output' || role === 'exception' || role === 'log'
    return {
      // The node id is the Link end, so Links and React Flow events map straight back to the domain.
      id: n.id,
      type: 'port',
      // Every node of an unmoved port shares the slot of the port's order, so a copy is placed explicitly when it is made.
      position: n.position ? { ...n.position } : { x: onRight ? OUTPUT_COLUMN_X : 0, y: row * PORT_ROW_HEIGHT },
      data: {},
    }
  })
}

// Inputs sit on the left of a component and outputs on the right, so a link to a hidden port ends on that side.
// Only a component has ports; every other node already uses side handles.
export function toEdges(diagram: Diagram, sideHandles = false): Edge[] {
  const handle = (nodeId: string, portId: string, side: 'left' | 'right') =>
    // A side id on a component is a port-less link and already names a rendered handle.
    sideHandles && diagram.resourceOf(nodeId)?.definition && !(SIDE_PORTS as readonly string[]).includes(portId) ? side : portId
  const dashed = new Set(diagram.links.filter((l) => isPortless(diagram, l)).map((l) => l.id))
  const edges = diagram.links.map((l) => ({
    id: l.id,
    source: l.sourceId,
    target: l.targetId,
    // Port ids double as the Handle ids rendered by PortList and PlacementNode (including side ids like 'top').
    sourceHandle: handle(l.sourceId, l.sourcePortId, 'right'),
    targetHandle: handle(l.targetId, l.targetPortId, 'left'),
    // Selects LinkEdge, which reads the live name from the Link so it can edit it in place.
    type: 'link',
    // Marker size scales with the 3px edge stroke (index.css), so the default 12.5 would be oversized.
    markerEnd: { type: MarkerType.ArrowClosed, width: 9, height: 9 },
  }))
  // Display only: the stored Links are untouched.
  const merged = mergeGroups(edges)
  return edges.map((e) => ({ ...e, data: { merged: merged.has(e.id), dashed: dashed.has(e.id) } }))
}
