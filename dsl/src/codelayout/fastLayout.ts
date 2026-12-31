import { routeCrosses } from './linkCrossings'
import type { ChartNodeBox } from './types'

// Layered layout without ELK, for levels where ELK needs seconds (it adds a dummy node per layer an edge crosses).
// Layers by longest path after DFS cycle breaking, rows ordered by barycenter, layers wrapped into bands so the
// drawing stays near 1.6:1. A link is straight unless that crosses a node; then it takes the shortest square route through
// the free gutters between columns and channels between bands (or round the outside). shortcut: routes may overlap each
// other and a link with no clean route stays straight.

const COL_GAP = 50
const ROW_GAP = 20
const BAND_GAP = 50
const SWEEPS = 4
const ASPECT = 1.6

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

/** `group`: a node to keep next to (an impl names its type), so it shares that node's column. */
export function fastLayout(nodes: { id: string; width: number; height: number; group?: string }[], edges: FastEdge[]): FastLayout {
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

  // Layers stay in order (sorted within a layer) but share columns of equal height, so a short layer leaves no half
  // empty column and a few deep layers do not make a thin tall strip. The column height is the one whose drawing fits
  // a 1.6:1 canvas at the largest scale; then it is one band, so the band wrap below only acts on a single wide column.
  const size = new Map(nodes.map((n) => [n.id, n]))
  const sequence = grouped(layers.flat(), new Map(nodes.flatMap((n) => (n.group && n.group !== n.id ? [[n.id, n.group] as const] : []))))
  const split = (rows: number) => Array.from({ length: Math.ceil(sequence.length / rows) }, (_, c) => sequence.slice(c * rows, (c + 1) * rows))
  const extent = (cols: string[][]) => ({
    w: cols.reduce((s, c) => s + Math.max(...c.map((id) => size.get(id)!.width)) + COL_GAP, -COL_GAP),
    h: Math.max(...cols.map((c) => c.reduce((s, id) => s + size.get(id)!.height + ROW_GAP, -ROW_GAP))),
  })
  const fitScale = (rows: number) => { const e = extent(split(rows)); return Math.min(ASPECT / e.w, 1 / e.h) }
  // Nodes are about 3 to 5 times wider than tall, so the best column height is near sqrt(n); 3 sqrt(n) bounds the search.
  let [best, bestScale] = [1, fitScale(1)]
  for (let rows = 2; rows <= Math.min(sequence.length, Math.ceil(3 * Math.sqrt(sequence.length))); rows++) {
    const s = fitScale(rows)
    if (s > bestScale) [best, bestScale] = [rows, s]
  }
  const columns = sequence.length ? split(best) : []
  const colW = columns.map((c) => Math.max(...c.map((id) => size.get(id)!.width)))
  const colH = columns.map((c) => c.reduce((s, id) => s + size.get(id)!.height + ROW_GAP, -ROW_GAP))
  const target = Infinity

  const boxes: ChartNodeBox[] = []
  const grid = new Map<string, Cell>()
  const bands: { top: number; bottom: number }[] = []
  let x = 0, y = 0, bandH = 0, width = 0
  const closeBand = () => bands.push({ top: y, bottom: y + bandH })
  columns.forEach((c, i) => {
    if (x > 0 && x + colW[i] > target) { closeBand(); y += bandH + BAND_GAP; x = 0; bandH = 0 }
    let cy = y
    for (const id of c) {
      const n = size.get(id)!
      boxes.push({ id, x: x + (colW[i] - n.width) / 2, y: cy, width: n.width, height: n.height })
      grid.set(id, { band: bands.length, left: x, right: x + colW[i] })
      cy += n.height + ROW_GAP
    }
    bandH = Math.max(bandH, colH[i])
    width = Math.max(width, x + colW[i])
    x += colW[i] + COL_GAP
  })
  closeBand()
  const byId = new Map(boxes.map((b) => [b.id, b]))
  const points = new Map<string, Point[]>()
  for (const e of edges) {
    const [a, b] = [byId.get(e.from)!, byId.get(e.to)!]
    const straight = [edgePoint(a, b), edgePoint(b, a)]
    const others = boxes.filter((o) => o !== a && o !== b)
    points.set(e.id, routeCrosses(straight, others) ? route(a, b, grid.get(e.from)!, grid.get(e.to)!, bands, width, others) ?? straight : straight)
  }
  return { nodes: boxes, points, width, height: y + bandH }
}

// Members of a group move to just after its first member (the type itself first, when it is in the level).
function grouped(ids: string[], group: Map<string, string>): string[] {
  const key = (id: string) => group.get(id) ?? id
  const first = new Map<string, number>()
  ids.forEach((id, i) => { if (!first.has(key(id))) first.set(key(id), i) })
  const index = new Map(ids.map((id, i) => [id, i]))
  return [...ids].sort((a, b) => first.get(key(a))! - first.get(key(b))! || Number(group.has(a)) - Number(group.has(b)) || index.get(a)! - index.get(b)!)
}

type Point = { x: number; y: number }
interface Cell { band: number; left: number; right: number } // the node's band and the x range of its column

// Square routes between a node's side and another's: out into the gutter beside its column, up or down to the channel
// above or below its band, along it (round the outside when the bands differ), then the same in reverse. The shortest
// route that crosses no other node wins; null when none does.
function route(a: ChartNodeBox, b: ChartNodeBox, ca: Cell, cb: Cell, bands: { top: number; bottom: number }[], width: number, others: ChartNodeBox[]): Point[] | null {
  const mid = (r: ChartNodeBox) => r.y + r.height / 2
  const gutters = (r: ChartNodeBox, c: Cell) => [{ edge: r.x + r.width, g: c.right + COL_GAP / 2 }, { edge: r.x, g: c.left - COL_GAP / 2 }]
  const channels = (c: Cell) => [bands[c.band].top - BAND_GAP / 2, bands[c.band].bottom + BAND_GAP / 2]
  const candidates: Point[][] = []
  for (const sa of gutters(a, ca)) for (const sb of gutters(b, cb)) {
    if (sa.g === sb.g && ca.band === cb.band) candidates.push([{ x: sa.edge, y: mid(a) }, { x: sa.g, y: mid(a) }, { x: sb.g, y: mid(b) }, { x: sb.edge, y: mid(b) }])
    for (const ya of channels(ca)) for (const yb of channels(cb)) {
      const lanes = ya === yb ? [null] : [-COL_GAP / 2, width + COL_GAP / 2]
      for (const lane of lanes) {
        const via = lane === null ? [] : [{ x: lane, y: ya }, { x: lane, y: yb }]
        candidates.push([{ x: sa.edge, y: mid(a) }, { x: sa.g, y: mid(a) }, { x: sa.g, y: ya }, ...via, { x: sb.g, y: yb }, { x: sb.g, y: mid(b) }, { x: sb.edge, y: mid(b) }])
      }
    }
  }
  const length = (p: Point[]) => p.reduce((s, q, i) => (i ? s + Math.abs(q.x - p[i - 1].x) + Math.abs(q.y - p[i - 1].y) : 0), 0)
  return candidates.sort((p, q) => length(p) - length(q)).find((p) => !routeCrosses(p, others)) ?? null
}

// Where the line from a box's centre toward another box's centre leaves the box.
function edgePoint(a: ChartNodeBox, b: ChartNodeBox): { x: number; y: number } {
  const [cx, cy] = [a.x + a.width / 2, a.y + a.height / 2]
  const [dx, dy] = [b.x + b.width / 2 - cx, b.y + b.height / 2 - cy]
  if (dx === 0 && dy === 0) return { x: cx, y: cy }
  const k = Math.min(dx === 0 ? Infinity : a.width / 2 / Math.abs(dx), dy === 0 ? Infinity : a.height / 2 / Math.abs(dy))
  return { x: cx + dx * k, y: cy + dy * k }
}

