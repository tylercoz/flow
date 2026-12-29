import type { Size } from '../domain/NodeBounds'
export type LayoutNodeKind = 'placement' | 'box' | 'diamond' | 'frame' | 'port'
// `first` and `last` pin a node to the left-most or right-most layer. A frame's `children` sit inside it and its own
// size is whatever fits them.
export type LayoutNode = { id: string; kind: LayoutNodeKind; size: Size; layer: 'first' | 'last' | null; children: LayoutNode[] }
// `label` is the size of the edge's name tag, or null when it has none; layout leaves room for it between the ends.
export type LayoutEdge = { id: string; source: string; target: string; label: Size | null }
// `nodes` holds the top-level nodes; a node that is in a frame is in that frame's `children` and nowhere else.
export type LayoutGraph = { nodes: LayoutNode[]; edges: LayoutEdge[] }
// Top-left corner and size in diagram coordinates, also for a node inside a frame.
export type Box = { x: number; y: number; width: number; height: number }
export type LayoutResult = ReadonlyMap<string, Box>
// The contract between the scheduler and a layout algorithm.
export interface LayoutEngine {
  layout(graph: LayoutGraph): Promise<LayoutResult>
}
