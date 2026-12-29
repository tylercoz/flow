import type { ELK, ElkExtendedEdge, ElkLabel, ElkNode } from 'elkjs/lib/elk-api'
import type { Size } from '../domain/NodeBounds'
import type { Box, LayoutEngine, LayoutGraph, LayoutNode, LayoutResult, LinkRoute } from './LayoutGraph'
const LAYER_GAP = 90
// Room between a link's label and each of its ends.
const LABEL_MARGIN = 24
// Left to right, in layers. Model order makes the text order break ties, so equal input gives equal output.
const ROOT_OPTIONS = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
  // Route and label coordinates in diagram space, whichever frame a link crosses.
  'org.eclipse.elk.json.edgeCoords': 'ROOT',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  // The greedy default reverses the link that is cheapest by degree, which can scramble the row. Walking in text order
  // reverses the link that closes the cycle, so the flow reads left to right and only that link points back.
  'elk.layered.cycleBreaking.strategy': 'DFS_NODE_ORDER',
  'elk.layered.spacing.nodeNodeBetweenLayers': String(LAYER_GAP),
  'elk.spacing.nodeNode': '50',
  'elk.spacing.componentComponent': '60',
}
// Room for the frame's title above its members.
const FRAME_PADDING = '[top=36,left=24,bottom=24,right=24]'
const LAYER_CONSTRAINT: Record<'first' | 'last', string> = { first: 'FIRST', last: 'LAST' }
// The ELK instance is passed in, so the app can run it in a worker and tests in-process.
export class ElkLayoutEngine implements LayoutEngine {
  private readonly elk: Pick<ELK, 'layout'>
  constructor(elk: Pick<ELK, 'layout'>) {
    this.elk = elk
  }
  async layout(graph: LayoutGraph): Promise<LayoutResult> {
    const result = new Map<string, Box>()
    if (graph.nodes.length === 0) return result
    const root: ElkNode = {
      id: 'root',
      layoutOptions: ROOT_OPTIONS,
      children: graph.nodes.map(toElk),
      edges: graph.edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target], labels: e.label ? [toElkLabel(e.id, e.label)] : [] })),
    }
    const laidOut = await this.elk.layout(root)
    collect(laidOut, 0, 0, result)
    const routes = new Map<string, LinkRoute>()
    for (const e of laidOut.edges ?? []) {
      const section = (e as ElkExtendedEdge).sections?.[0]
      if (!section) continue
      const label = e.labels?.[0]
      routes.set(e.id, {
        points: [section.startPoint, ...(section.bendPoints ?? []), section.endPoint],
        label: label ? { x: label.x ?? 0, y: label.y ?? 0, width: label.width ?? 0, height: label.height ?? 0 } : null,
      })
    }
    return Object.assign(result, { routes })
  }
}
// ELK puts a label in a layer of its own, with a full layer gap on each side, and no option narrows those gaps. The
// width it is given is cut by what those gaps add beyond the margin, so the ends sit max(2 gaps, label + 2 margins)
// apart. ELK's JSON import drops a label without text; only the size matters here, so any text will do.
function toElkLabel(edgeId: string, size: Size): ElkLabel {
  const width = Math.max(0, size.width - 2 * (LAYER_GAP - LABEL_MARGIN))
  return { id: `${edgeId}:label`, text: ' ', width, height: size.height }
}
function toElk(node: LayoutNode): ElkNode {
  const layoutOptions: Record<string, string> = {}
  if (node.layer) layoutOptions['elk.layered.layering.layerConstraint'] = LAYER_CONSTRAINT[node.layer]
  if (node.kind === 'frame') {
    layoutOptions['elk.padding'] = FRAME_PADDING
    // ELK does not pass the root's spacing down to a frame, whose own default leaves no room for a link's label.
    layoutOptions['elk.layered.spacing.nodeNodeBetweenLayers'] = ROOT_OPTIONS['elk.layered.spacing.nodeNodeBetweenLayers']
    layoutOptions['elk.spacing.nodeNode'] = ROOT_OPTIONS['elk.spacing.nodeNode']
    layoutOptions['elk.layered.cycleBreaking.strategy'] = ROOT_OPTIONS['elk.layered.cycleBreaking.strategy']
    return { id: node.id, layoutOptions, children: node.children.map(toElk) }
  }
  // A port is a measured handle, so it must stay where the node draws it.
  if (node.ports?.length) layoutOptions['elk.portConstraints'] = 'FIXED_POS'
  const ports = node.ports?.map((p) => ({ id: p.id, x: p.x, y: p.y, width: 0, height: 0, layoutOptions: { 'elk.port.side': p.side } }))
  return { id: node.id, width: node.size.width, height: node.size.height, layoutOptions, ...(ports && { ports }) }
}
// ELK positions a child relative to its parent; the chart wants diagram coordinates.
function collect(node: ElkNode, offsetX: number, offsetY: number, out: Map<string, Box>): void {
  for (const child of node.children ?? []) {
    const x = offsetX + (child.x ?? 0)
    const y = offsetY + (child.y ?? 0)
    out.set(child.id, { x, y, width: child.width ?? 0, height: child.height ?? 0 })
    collect(child, x, y, out)
  }
}
