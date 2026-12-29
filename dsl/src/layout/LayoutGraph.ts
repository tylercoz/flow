import type { Size } from '../domain/NodeBounds'
export type LayoutNodeKind = 'placement' | 'box' | 'diamond' | 'frame' | 'port'
// `first` and `last` pin a node to the left-most or right-most layer. A frame's `children` sit inside it and its own
// size is whatever fits them.
export type LayoutNode = { id: string; kind: LayoutNodeKind; size: Size; layer: 'first' | 'last' | null; children: LayoutNode[]; ports?: LayoutPort[] }
// A fixed spot on a node's border where links attach, relative to the node's top-left corner. An edge names it in
// `source` or `target` instead of the node.
export type LayoutPort = { id: string; side: 'WEST' | 'EAST' | 'NORTH' | 'SOUTH'; x: number; y: number }
// `label` is the size of the edge's name tag, or null when it has none; layout leaves room for it between the ends.
export type LayoutEdge = { id: string; source: string; target: string; label: Size | null }
// `nodes` holds the top-level nodes; a node that is in a frame is in that frame's `children` and nowhere else.
export type LayoutGraph = { nodes: LayoutNode[]; edges: LayoutEdge[] }
// Top-left corner and size in diagram coordinates, also for a node inside a frame.
export type Box = { x: number; y: number; width: number; height: number }
// ELK's route for one link, in diagram coordinates: start, bend points, end. `label` is where it put the name tag.
// The ends lie on the node boxes, so the view moves the first and last run onto the handles' rows.
export type LinkRoute = { points: { x: number; y: number }[]; label: Box | null }
// `routes` is keyed by link id.
export type LayoutResult = ReadonlyMap<string, Box> & { routes?: ReadonlyMap<string, LinkRoute> }
// The contract between the scheduler and a layout algorithm.
export interface LayoutEngine {
  layout(graph: LayoutGraph): Promise<LayoutResult>
}
