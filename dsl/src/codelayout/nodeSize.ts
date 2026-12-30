import type { FactNode } from '../facts/types'

// Monospace advance at the chart's font sizes (name 14px bold, kind line 12px, link label 14px; see codechart.css).
const NAME_CHAR = 8.6
const KIND_CHAR = 7.4
const LABEL_CHAR = 8.6
const PADDING = 32
const MIN_WIDTH = 104
const HEIGHT = 58

export const LABEL_HEIGHT = 26
const LABEL_EXTRA_WIDTH = 22

// Wide enough for the longer of the name and the kind line.
export function nodeSize(node: FactNode): { width: number; height: number } {
  const text = Math.max(node.name.length * NAME_CHAR, node.kind.length * KIND_CHAR)
  return { width: Math.max(MIN_WIDTH, Math.ceil(text) + PADDING), height: HEIGHT }
}

export function labelText(kind: string, count: number): string {
  return count > 1 ? `${kind} ×${count}` : kind
}

export function labelSize(text: string): { width: number; height: number } {
  return { width: Math.ceil(text.length * LABEL_CHAR) + LABEL_EXTRA_WIDTH, height: LABEL_HEIGHT }
}
