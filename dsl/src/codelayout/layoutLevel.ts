import type { FactLink } from '../facts/types'
import type { ELK, ElkExtendedEdge, ElkNode } from 'elkjs/lib/elk-api'
import { fastLayout } from './fastLayout'
import { routeCrosses } from './linkCrossings'
import { labelSize, labelText, LABEL_HEIGHT } from './nodeSize'
import type { ChartEdge, ChartLayout, ChartNodeBox, LevelInput, NodeSizeFn } from './types'

const LAYER_GAP = 90
const LABEL_LIFT = 4 // label rests this far above its line
const LANE_FIRST = LABEL_HEIGHT + 16 // below the lowest node, so a label fits between node and lane
const LANE_STEP = LABEL_HEIGHT + 16

// ELK needs seconds beyond this (measured, no labels: 60 nodes/160 links 0.4 s, 150/430 7.6 s); bigger levels use fastLayout.
export const ELK_MAX_NODES = 60
export const ELK_MAX_LINKS = 180
// About the canvas at a common window size (1.6 wide : 1). Only used to pick between two layouts of one level.
const TARGET_CANVAS = { width: 1280, height: 800 }
const READABLE_SCALE = 0.6 // node names are about 8 px here; ELK's routes and labels are better, so it wins above this

// Left to right. Text order breaks ties, so equal input gives equal output. Walking in text order reverses the
// link that closes a cycle (greedy reverses the wrong one and scrambles the row).
const OPTIONS = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.layered.cycleBreaking.strategy': 'DFS_NODE_ORDER',
  'elk.layered.spacing.nodeNodeBetweenLayers': String(LAYER_GAP),
  'elk.spacing.nodeNode': '60',
  'elk.edgeRouting': 'ORTHOGONAL',
  // Clearance so a route bends around a node it passes instead of grazing it.
  'elk.spacing.edgeNode': '24',
  'elk.layered.spacing.edgeNodeBetweenLayers': '24',
  'elk.spacing.edgeEdge': '14',
  'elk.layered.spacing.edgeEdgeBetweenLayers': '14',
  'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
  'elk.layered.thoroughness': '10',
  'elk.spacing.componentComponent': '60',
}

type Point = { x: number; y: number }
type Rect = { x: number; y: number; width: number; height: number }

let elkInstance: Pick<ELK, 'layout'> | null = null
/** The app passes ELK built on a web worker; tests pass the bundled one. */
export function setLayoutElk(elk: Pick<ELK, 'layout'> | null): void {
  elkInstance = elk
}

async function getElk(): Promise<Pick<ELK, 'layout'>> {
  if (elkInstance) return elkInstance
  if (typeof Worker === 'undefined') throw new Error('No ELK: call setLayoutElk first')
  const { default: ElkApi } = await import('elkjs/lib/elk-api')
  elkInstance = new ElkApi({ workerFactory: () => new Worker(new URL('elkjs/lib/elk-worker.min.js', import.meta.url)) })
  return elkInstance
}

export async function layoutLevel(level: LevelInput, sizes: NodeSizeFn): Promise<ChartLayout> {
  if (level.nodes.length === 0) return { nodes: [], edges: [], width: 0, height: 0 }
  const elk = await getElk()

  const nodeIds = new Set(level.nodes.map((n) => n.id))
  const links = level.links.filter((l) => nodeIds.has(l.from) && nodeIds.has(l.to) && l.from !== l.to)
  // One drawn link per ordered pair: parallel kinds share a line and a label ("calls, uses type x5").
  const pairs = new Map<string, FactLink[]>()
  for (const l of links) pairs.set(`${l.from}>${l.to}`, [...(pairs.get(`${l.from}>${l.to}`) ?? []), l])
  const edges = [...pairs.values()].map((group) => {
    const kinds = [...new Set(group.map((l) => l.kind))]
    const count = group.reduce((sum, l) => sum + (l.count ?? 1), 0)
    const label = labelText(kinds.join(', '), count)
    const certainty = group.some((l) => l.certainty === 'proven') ? 'proven' : 'approximate'
    return { id: `${group[0].from}>${group[0].to}>${kinds.join('+')}`, from: group[0].from, to: group[0].to, label, size: labelSize(label), certainty, count } as const
  })

  const fast = layoutFast(level, edges, sizes)
  if (level.nodes.length > ELK_MAX_NODES || edges.length > ELK_MAX_LINKS) return fast
  const elkLaid = await layoutElk(elk, level, edges, sizes)
  // ELK puts each layer in one column, so a level of many unlinked or parallel nodes becomes a wide strip that fits
  // the canvas at an unreadable scale; the packed fast layout wins unless ELK fits at least as large.
  return fitScale(elkLaid) >= Math.min(READABLE_SCALE, fitScale(fast)) ? elkLaid : fast
}

/** The zoom a layout is drawn at when fitted into the target canvas; never above 1, as the chart never zooms in to fit. */
export function fitScale(l: ChartLayout): number {
  return Math.min(1, TARGET_CANVAS.width / l.width, TARGET_CANVAS.height / l.height)
}

type LaidEdge = { id: string; from: string; to: string; label: string; size: { width: number; height: number }; certainty: 'proven' | 'approximate'; count: number }

// An impl names its type in data.target; the impl joins that type's group so the two share a column.
function implGroups(level: LevelInput): Map<string, string> {
  const typeByName = new Map(level.nodes.filter((n) => n.kind !== 'impl').map((n) => [n.name, n.id]))
  const groups = new Map<string, string>()
  for (const n of level.nodes) {
    const target = n.kind === 'impl' ? (n.data as { target?: unknown }).target : undefined
    if (typeof target === 'string') groups.set(n.id, typeByName.get(target.replace(/<.*$/, '')) ?? `impl:${target}`)
  }
  return groups
}

async function layoutElk(elk: Pick<ELK, 'layout'>, level: LevelInput, edges: LaidEdge[], sizes: NodeSizeFn): Promise<ChartLayout> {

  const root: ElkNode = {
    id: 'root',
    layoutOptions: OPTIONS,
    children: level.nodes.map((n) => ({ id: n.id, ...sizes(n) })),
    edges: edges.map((e) => ({
      id: e.id,
      sources: [e.from],
      targets: [e.to],
      // No ELK label: a label costs a dummy node per link (about 3x the time) and its own wide layer. Labels are placed below.
    })),
  }
  const laid = await elk.layout(root)

  const boxes = new Map<string, ChartNodeBox>((laid.children ?? []).map((c) => [c.id, { id: c.id, x: c.x ?? 0, y: c.y ?? 0, width: c.width ?? 0, height: c.height ?? 0 }]))
  const elkEdges = new Map((laid.edges ?? []).map((e) => [e.id, e as ElkExtendedEdge]))
  const bottom = Math.max(...[...boxes.values()].map((b) => b.y + b.height))

  // Back links: the target lies wholly left of the source. They loop under the row, each in its own lane.
  const isBack = (e: { from: string; to: string }) => {
    const [s, t] = [boxes.get(e.from)!, boxes.get(e.to)!]
    return t.x + t.width <= s.x
  }
  const others = (e: { from: string; to: string }) => [...boxes.values()].filter((n) => n.id !== e.from && n.id !== e.to)
  const laneRoute = (e: (typeof edges)[number], sx: number, tx: number, laneY: number) => {
    const [s, t] = [boxes.get(e.from)!, boxes.get(e.to)!]
    return [{ x: sx, y: s.y + s.height }, { x: sx, y: laneY }, { x: tx, y: laneY }, { x: tx, y: t.y + t.height }]
  }
  // A lane's vertical drops from the node's bottom; when another node sits below it, ELK's own route is used.
  let back = edges.filter(isBack).sort((a, b) => span(boxes, a) - span(boxes, b))
  let slots = bottomSlots(back, boxes)
  for (let pass = 0; pass < 3; pass++) {
    const free = back.filter((e) => !routeCrosses(laneRoute(e, slots.get(`${e.id}:from`)!, slots.get(`${e.id}:to`)!, bottom + LANE_FIRST), others(e), 0))
    if (free.length === back.length) break
    back = free
    slots = bottomSlots(back, boxes)
  }
  const out: ChartEdge[] = edges.map((e) => {
    const base = { id: e.id, from: e.from, to: e.to, label: e.label, certainty: e.certainty, count: e.count }
    const lane = back.indexOf(e)
    if (lane >= 0) {
      const sx = slots.get(`${e.id}:from`)!
      const tx = slots.get(`${e.id}:to`)!
      const laneY = bottom + LANE_FIRST + lane * LANE_STEP
      const points = laneRoute(e, sx, tx, laneY)
      // Centred on the lane unless it is wider than the run between the verticals; then it sits right of both.
      const [lo, hi] = [Math.min(sx, tx), Math.max(sx, tx)]
      const x = e.size.width <= hi - lo - 12 ? (lo + hi) / 2 - e.size.width / 2 : hi + 6
      return { ...base, points, labelBox: { x, y: laneY - LABEL_LIFT - e.size.height, ...e.size } }
    }
    const section = elkEdges.get(e.id)?.sections?.[0]
    const points: Point[] = section ? [section.startPoint, ...(section.bendPoints ?? []), section.endPoint] : []
    const elkLabel = elkEdges.get(e.id)?.labels?.[0]
    const mid = elkLabel ? (elkLabel.x ?? 0) + (elkLabel.width ?? 0) / 2 : middleOfLongestRun(points)
    const x = mid - e.size.width / 2
    // Above the highest the line gets across the label's span.
    const top = topOfLine(points, x, x + e.size.width) ?? points[0]?.y ?? 0
    return { ...base, points, labelBox: { x, y: top - LABEL_LIFT - e.size.height, ...e.size } }
  })

  return normalise([...boxes.values()], spreadLabels(out, [...boxes.values()]))
}

function layoutFast(level: LevelInput, edges: LaidEdge[], sizes: NodeSizeFn): ChartLayout {
  const groups = implGroups(level)
  const laid = fastLayout(level.nodes.map((n) => ({ id: n.id, ...sizes(n), group: groups.get(n.id) })), edges)
  const out: ChartEdge[] = edges.map((e) => {
    const points = laid.points.get(e.id)!
    // Square routes have short stubs at the ends: the label rides the longest horizontal run.
    const run = points.slice(1).map((q, i) => [points[i], q] as const).reduce((best, s) => (Math.abs(s[1].x - s[0].x) > Math.abs(best[1].x - best[0].x) ? s : best))
    const x = (run[0].x + run[1].x) / 2 - e.size.width / 2
    const top = topOfLine(points, x, x + e.size.width) ?? points[0].y
    return { id: e.id, from: e.from, to: e.to, label: e.label, certainty: e.certainty, count: e.count, points, labelBox: { x, y: top - LABEL_LIFT - e.size.height, ...e.size } }
  })
  return normalise(laid.nodes, spreadLabels(out, laid.nodes, true))
}

const LABEL_GAP = 2 // clear air kept around a label

const touches = (a: Rect, b: Rect, gap: number) => a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap

// A label that lands on another label, a node or another link's line moves along its own line or up, never down.
// Order of tries: sideways first (cheap), then up one label height at a time. If nothing is clear, the first spot with
// no label or node on it wins; failing that the label stays. shortcut: greedy in link order, not optimal.
function spreadLabels(edges: ChartEdge[], nodes: ChartNodeBox[], cheap = false): ChartEdge[] {
  const placed: Rect[] = []
  return edges.map((e) => {
    const box = e.labelBox
    if (!box) return e
    const foreign = cheap ? [] : edges.filter((o) => o !== e).map((o) => o.points)
    const spots: Rect[] = []
    for (let up = 0; up <= 4; up++) for (const dx of cheap ? [0, 40, -40] : [0, 40, -40, 80, -80, 120, -120]) {
      const x = box.x + dx
      const top = topOfLine(e.points, x, x + box.width)
      if (top === null) continue
      spots.push({ x, y: top - LABEL_LIFT - box.height - up * (box.height + LABEL_GAP), width: box.width, height: box.height })
    }
    // A vertical run (two nodes stacked in one column) has no room above it: the label sits beside its middle.
    for (let i = 1; i < e.points.length; i++) {
      const [a, b] = [e.points[i - 1], e.points[i]]
      if (a.x !== b.x || Math.abs(b.y - a.y) < 4) continue
      const y = (a.y + b.y) / 2 - box.height / 2
      spots.push({ x: a.x + LABEL_LIFT, y, width: box.width, height: box.height }, { x: a.x - LABEL_LIFT - box.width, y, width: box.width, height: box.height })
    }
    const blocked = (s: Rect) => placed.some((p) => touches(s, p, LABEL_GAP)) || nodes.some((n) => touches(s, n, LABEL_GAP))
    const onLine = (s: Rect) => foreign.some((pts) => routeCrosses(pts, [s], 0))
    const spot = spots.find((s) => !blocked(s) && !onLine(s)) ?? spots.find((s) => !blocked(s)) ?? box
    placed.push(spot)
    return spot === box ? e : { ...e, labelBox: spot }
  })
}

function span(boxes: Map<string, ChartNodeBox>, e: { from: string; to: string }): number {
  return Math.abs(boxes.get(e.from)!.x - boxes.get(e.to)!.x)
}

// Back links sharing a node spread along its bottom side, so their verticals never lie on each other.
function bottomSlots(back: { id: string; from: string; to: string }[], boxes: Map<string, ChartNodeBox>): Map<string, number> {
  const ends = new Map<string, string[]>()
  for (const e of back) for (const [role, node] of [['from', e.from], ['to', e.to]] as const) ends.set(node, [...(ends.get(node) ?? []), `${e.id}:${role}`])
  const slots = new Map<string, number>()
  for (const [node, keys] of ends) {
    const b = boxes.get(node)!
    keys.forEach((k, i) => slots.set(k, b.x + (b.width * (i + 1)) / (keys.length + 1)))
  }
  return slots
}

function middleOfLongestRun(points: Point[]): number {
  let best = { len: -1, mid: points[0]?.x ?? 0 }
  for (let i = 1; i < points.length; i++) {
    const len = Math.abs(points[i].x - points[i - 1].x)
    if (len > best.len) best = { len, mid: (points[i].x + points[i - 1].x) / 2 }
  }
  return best.mid
}

// The smallest y the polyline reaches between x = from and x = to; null when no segment spans that range.
export function topOfLine(points: Point[], from: number, to: number): number | null {
  let top: number | null = null
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]]
    const [lo, hi] = [Math.max(from, Math.min(a.x, b.x)), Math.min(to, Math.max(a.x, b.x))]
    if (lo > hi) continue
    const yAt = (x: number) => (a.x === b.x ? Math.min(a.y, b.y) : a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x))
    const y = Math.min(yAt(lo), yAt(hi))
    top = top === null ? y : Math.min(top, y)
  }
  return top
}

// Moves everything so the top-left of the drawing is (0, 0) and reports the size.
function normalise(nodes: ChartNodeBox[], edges: ChartEdge[]): ChartLayout {
  const rects: Rect[] = [...nodes, ...edges.flatMap((e) => (e.labelBox ? [e.labelBox] : [])), ...edges.flatMap((e) => e.points.map((p) => ({ x: p.x, y: p.y, width: 0, height: 0 })))]
  const minX = Math.min(...rects.map((r) => r.x))
  const minY = Math.min(...rects.map((r) => r.y))
  const maxX = Math.max(...rects.map((r) => r.x + r.width))
  const maxY = Math.max(...rects.map((r) => r.y + r.height))
  const move = (r: Rect): Rect => ({ ...r, x: r.x - minX, y: r.y - minY })
  return {
    nodes: nodes.map((n) => ({ ...n, ...move(n) })),
    edges: edges.map((e) => ({ ...e, points: e.points.map((p) => ({ x: p.x - minX, y: p.y - minY })), labelBox: e.labelBox && move(e.labelBox) })),
    width: maxX - minX,
    height: maxY - minY,
  }
}

