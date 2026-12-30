import type { FactNode } from '../facts/types'

const CHAR_WIDTH = 7.2 // monospace UI font estimate, same as the old link labels
const PADDING = 32
const MIN_WIDTH = 96
const HEIGHT = 52

export const LABEL_HEIGHT = 24
const LABEL_EXTRA_WIDTH = 22

// Wide enough for the longer of the name and the kind line.
export function nodeSize(node: FactNode): { width: number; height: number } {
  const chars = Math.max(node.name.length, node.kind.length)
  return { width: Math.max(MIN_WIDTH, Math.ceil(chars * CHAR_WIDTH) + PADDING), height: HEIGHT }
}

export function labelText(kind: string, count: number): string {
  return count > 1 ? `${kind} ×${count}` : kind
}

export function labelSize(text: string): { width: number; height: number } {
  return { width: Math.ceil(text.length * CHAR_WIDTH) + LABEL_EXTRA_WIDTH, height: LABEL_HEIGHT }
}
