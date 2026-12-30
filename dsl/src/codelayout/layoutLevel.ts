import type { ChartLayout, LevelInput, NodeSizeFn } from './types'

// Stub until the real layout lands in the next commit.
export function layoutLevel(level: LevelInput, _sizes: NodeSizeFn): Promise<ChartLayout> {
  return Promise.resolve({ nodes: level.nodes.map((n, i) => ({ id: n.id, x: i * 200, y: 0, width: 160, height: 60 })), edges: [], width: level.nodes.length * 200, height: 60 })
}
