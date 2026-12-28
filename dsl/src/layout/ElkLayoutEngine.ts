import type { ELK, ElkNode } from 'elkjs/lib/elk-api'
import type { Box, LayoutEngine, LayoutGraph, LayoutNode, LayoutResult } from './LayoutGraph'
// Left to right, in layers. Model order makes the text order break ties, so equal input gives equal output.
const ROOT_OPTIONS = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.layered.spacing.nodeNodeBetweenLayers': '90',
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
      edges: graph.edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
    }
    collect(await this.elk.layout(root), 0, 0, result)
    return result
  }
}
function toElk(node: LayoutNode): ElkNode {
  const layoutOptions: Record<string, string> = {}
  if (node.layer) layoutOptions['elk.layered.layering.layerConstraint'] = LAYER_CONSTRAINT[node.layer]
  if (node.kind === 'frame') {
    layoutOptions['elk.padding'] = FRAME_PADDING
    return { id: node.id, layoutOptions, children: node.children.map(toElk) }
  }
  return { id: node.id, width: node.size.width, height: node.size.height, layoutOptions }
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
