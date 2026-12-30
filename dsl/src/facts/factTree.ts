import type { FactList, FactNode } from './types'

export function nodeById(list: FactList): Map<string, FactNode> {
  return new Map(list.nodes.map((n) => [n.id, n]))
}

export function childrenOf(list: FactList, id: string): FactNode[] {
  return list.nodes.filter((n) => n.parent === id)
}

export function parentOf(list: FactList, id: string): FactNode | undefined {
  const parent = list.nodes.find((n) => n.id === id)?.parent
  return parent == null ? undefined : list.nodes.find((n) => n.id === parent)
}
