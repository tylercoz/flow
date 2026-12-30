import type { ChartNodeBox } from './types'

// Layered layout without ELK, for levels where ELK needs seconds (it adds a dummy node per layer an edge crosses).
// Layers by longest path after DFS cycle breaking, rows ordered by barycenter, layers wrapped into bands so the
// drawing stays near 1.6:1, links drawn straight. shortcut: no crossing-free routing, links may cross nodes; upgrade
// by routing around boxes if long straight links read badly.

const COL_GAP = 70
const ROW_GAP = 20
const BAND_GAP = 60
const SWEEPS = 4
const ASPECT = 1.6
const MAX_COLUMN_HEIGHT_NODES = 12 // a layer taller than this splits into side-by-side columns

export interface FastEdge { id: string; from: string; to: string }
export interface FastLayout { nodes: ChartNodeBox[]; points: Map<string, { x: number; y: number }[]>; width: number; height: number }

/** Layer index per node id. Back edges (found walking in text order) are ignored so every layer step is forward. */
export function assignLayers(ids: string[], edges: FastEdge[]): Map<string, number> {
  const out = new Map<string, string[]>(ids.map((i) => [i, []]))
  for (const e of edges) out.get(e.from)?.push(e.to)
  const state = new Map<string, 0 | 1 | 2>() // 1 on the DFS stack, 2 finished
  const order: string[] = [] // reverse postorder = a topological order of the forward edges
  const forward = new Map<string, string[]>(ids.map((i) => [i, []]))
  for (const root of ids) {
    if (state.has(root)) continue
    const stack: { id: string; next: number }[] = [{ id: root, next: 0 }]
    state.set(root, 1)
    while (stack.length) {
      const top = stack[stack.length - 1]
      const targets = out.get(top.id)!
      if (top.next < targets.length) {
        const t = targets[top.next++]
        if (state.get(t) === 1) continue // closes a cycle: dropped for layering
        forward.get(top.id)!.push(t)
        if (!state.has(t)) { state.set(t, 1); stack.push({ id: t, next: 0 }) }
      } else {
        state.set(top.id, 2)
        order.push(top.id)
        stack.pop()
      }
    }
  }
  const layer = new Map<string, number>(ids.map((i) => [i, 0]))
  for (const id of order.reverse()) for (const t of forward.get(id)!) layer.set(t, Math.max(layer.get(t)!, layer.get(id)! + 1))
  return layer
}

export function fastLayout(nodes: { id: string; width: number; height: number }[], edges: FastEdge[]): FastLayout {
  const layer = assignLayers(nodes.map((n) => n.id), edges)
  const depth = Math.max(0, ...layer.values()) + 1
  const layers: string[][] = Array.from({ length: depth }, () => [])
  for (const n of nodes) layers[layer.get(n.id)!].push(n.id)

  const nbrs = new Map<string, string[]>(nodes.map((n) => [n.id, []]))
  for (const e of edges) { nbrs.get(e.from)?.push(e.to); nbrs.get(e.to)?.push(e.from) }
  const pos = new Map<string, number>()
  const reindex = () => layers.forEach((l) => l.forEach((id, i) => pos.set(id, l.length > 1 ? i / (l.length - 1) : 0.5)))
  reindex()
  for (let s = 0; s < SWEEPS; s++) {
    for (const l of s % 2 ? [...layers].reverse() : layers) {
      const bary = new Map(l.map((id) => {
        const ns = nbrs.get(id)!.filter((o) => layer.get(o) !== layer.get(id))
        return [id, ns.length ? ns.reduce((sum, o) => sum + pos.get(o)!, 0) / ns.length : pos.get(id)!] as const
      }))
      l.sort((a, b) => bary.get(a)! - bary.get(b)!)
      l.forEach((id, i) => pos.set(id, l.length > 1 ? i / (l.length - 1) : 0.5))
    }
  }

  // Columns: a tall layer splits so no column holds more than MAX_COLUMN_HEIGHT_NODES nodes.
  const size = new Map(nodes.map((n) => [n.id, n]))
  const columns: string[][] = layers.flatMap((l) => {
    const cols = Math.max(1, Math.ceil(l.length / MAX_COLUMN_HEIGHT_NODES))
    const per = Math.ceil(l.length / cols)
    return Array.from({ length: cols }, (_, c) => l.slice(c * per, (c + 1) * per)).filter((c) => c.length)
  })
  const colW = columns.map((c) => Math.max(...c.map((id) => size.get(id)!.width)))
  const colH = columns.map((c) => c.reduce((s, id) => s + size.get(id)!.height + ROW_GAP, -ROW_GAP))
  const area = colW.reduce((s, w, i) => s + (w + COL_GAP) * (colH[i] + BAND_GAP), 0)
  const target = Math.max(Math.max(...colW), Math.sqrt(area * ASPECT))

  const boxes: ChartNodeBox[] = []
  let x = 0, y = 0, bandH = 0, width = 0
  columns.forEach((c, i) => {
    if (x > 0 && x + colW[i] > target) { y += bandH + BAND_GAP; x = 0; bandH = 0 }
    let cy = y
    for (const id of c) {
      const n = size.get(id)!
      boxes.push({ id, x: x + (colW[i] - n.width) / 2, y: cy, width: n.width, height: n.height })
      cy += n.height + ROW_GAP
    }
    bandH = Math.max(bandH, colH[i])
    width = Math.max(width, x + colW[i])
    x += colW[i] + COL_GAP
  })
  const byId = new Map(boxes.map((b) => [b.id, b]))
  const points = new Map<string, { x: number; y: number }[]>()
  for (const e of edges) points.set(e.id, [edgePoint(byId.get(e.from)!, byId.get(e.to)!), edgePoint(byId.get(e.to)!, byId.get(e.from)!)])
  return { nodes: boxes, points, width, height: y + bandH }
}

// Where the line from a box's centre toward another box's centre leaves the box.
function edgePoint(a: ChartNodeBox, b: ChartNodeBox): { x: number; y: number } {
  const [cx, cy] = [a.x + a.width / 2, a.y + a.height / 2]
  const [dx, dy] = [b.x + b.width / 2 - cx, b.y + b.height / 2 - cy]
  if (dx === 0 && dy === 0) return { x: cx, y: cy }
  const k = Math.min(dx === 0 ? Infinity : a.width / 2 / Math.abs(dx), dy === 0 ? Infinity : a.height / 2 / Math.abs(dy))
  return { x: cx + dx * k, y: cy + dy * k }
}

