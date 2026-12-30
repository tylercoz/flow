import type { ChartLayout, LevelInput, NodeSizeFn } from './types'

// Measured (node): ELK 100 nodes 2 s, 200 nodes 12.7 s; fastLayout 400 nodes/1200 links 0.06 s (layoutLevel switches at
// ELK_MAX_NODES). The cap is the readability limit, not speed; thousands overflow the stack in ELK. A level with links is cut to its most linked nodes; a level without links is only drawn as a grid.
export const MAX_LEVEL_NODES = 400
export const MAX_LEVEL_LINKS = 1200
export const MAX_GRID_NODES = 1000
export const LAYOUT_TIMEOUT_MS = 20_000

export interface LevelCap { level: LevelInput; notice: string | null }

const pairKey = (from: string, to: string) => `${from}>${to}`

/** Distinct (from, to) pairs between different nodes of the level: what ELK actually routes. */
export function mergedPairCount(level: LevelInput): number {
  const ids = new Set(level.nodes.map((n) => n.id))
  const pairs = new Set<string>()
  for (const l of level.links) if (l.from !== l.to && ids.has(l.from) && ids.has(l.to)) pairs.add(pairKey(l.from, l.to))
  return pairs.size
}

/**
 * Keeps the most linked nodes when the level has too many, and drops all links when even those carry too many
 * merged pairs. `links: []` in the result means the chart lays the nodes out as a plain grid.
 */
export function capLevel(level: LevelInput): LevelCap {
  const total = level.nodes.length
  let nodes = level.nodes
  const nodeLimit = mergedPairCount(level) === 0 ? MAX_GRID_NODES : MAX_LEVEL_NODES
  if (total > nodeLimit) {
    const degree = new Map<string, Set<string>>()
    for (const l of level.links) {
      if (l.from === l.to) continue
      for (const [a, b] of [[l.from, l.to], [l.to, l.from]]) degree.set(a, (degree.get(a) ?? new Set()).add(b))
    }
    const rank = new Map(level.nodes.map((n, i) => [n.id, i]))
    nodes = [...level.nodes].sort((a, b) => (degree.get(b.id)?.size ?? 0) - (degree.get(a.id)?.size ?? 0) || rank.get(a.id)! - rank.get(b.id)!).slice(0, nodeLimit)
    nodes.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!) // text order keeps the layout stable
  }
  const kept = new Set(nodes.map((n) => n.id))
  let links = total > nodeLimit ? level.links.filter((l) => kept.has(l.from) && kept.has(l.to)) : level.links
  const capped = total > nodeLimit
  const pairs = mergedPairCount({ nodes, links })
  const tooManyLinks = pairs > MAX_LEVEL_LINKS
  if (tooManyLinks) links = []
  if (!capped && !tooManyLinks) return { level, notice: null }
  const shown = capped ? `showing the ${nodes.length} most linked of ${total}` : `showing all ${total} without links (${pairs} links)`
  const notice = capped
    ? `Level too big (${total} nodes): ${shown}${tooManyLinks ? ', without links' : ''}. Use the Hiding panel or open a child.`
    : `Level has too many links (${pairs}, limit ${MAX_LEVEL_LINKS}): ${shown}. Use the Hiding panel or open a child.`
  return { level: { nodes, links }, notice }
}

/** Left to right rows of equal-ish width, for levels that are drawn without links. */
export function gridLayout(level: LevelInput, sizes: NodeSizeFn): ChartLayout {
  const GAP = 24
  const cols = Math.max(1, Math.ceil(Math.sqrt(level.nodes.length * 1.6)))
  const boxes = level.nodes.map((n) => ({ id: n.id, ...sizes(n) }))
  const colW: number[] = []
  boxes.forEach((b, i) => { colW[i % cols] = Math.max(colW[i % cols] ?? 0, b.width) })
  const rowH = boxes[0]?.height ?? 0
  const x0 = colW.map((_, c) => colW.slice(0, c).reduce((s, w) => s + w + GAP, 0))
  const nodes = boxes.map((b, i) => ({ id: b.id, x: x0[i % cols], y: Math.floor(i / cols) * (rowH + GAP), width: b.width, height: b.height }))
  const rows = Math.ceil(boxes.length / cols)
  return { nodes, edges: [], width: colW.reduce((s, w) => s + w + GAP, -GAP), height: Math.max(0, rows * (rowH + GAP) - GAP) }
}

/** Rejects with a readable reason when the layout throws or takes longer than `ms`. */
export function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Layout took longer than ${ms / 1000} s`)), ms)
    work.then(resolve, (e) => reject(new Error(`Layout failed: ${e instanceof Error ? e.message : String(e)}`))).finally(() => clearTimeout(timer))
  })
}
