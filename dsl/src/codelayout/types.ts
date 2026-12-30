import type { FactLink, FactNode } from '../facts/types'

// Contract between the code layout and the chart. One container level: its children as nodes, links already
// folded onto those children (see levelOf). No ports: each link runs node to node.
export interface LevelInput { nodes: FactNode[]; links: FactLink[] }

export interface ChartNodeBox { id: string; x: number; y: number; width: number; height: number }

export interface ChartEdge {
  id: string
  from: string
  to: string
  points: { x: number; y: number }[]
  label: string | null
  labelBox: { x: number; y: number; width: number; height: number } | null
  certainty: 'proven' | 'approximate'
  count: number
}

export interface ChartLayout { nodes: ChartNodeBox[]; edges: ChartEdge[]; width: number; height: number }

export interface NodeSizeFn { (node: FactNode): { width: number; height: number } }

export type LayoutLevel = (level: LevelInput, sizes: NodeSizeFn) => Promise<ChartLayout>
