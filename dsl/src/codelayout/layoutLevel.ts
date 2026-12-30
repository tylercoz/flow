import type { ELK, ElkExtendedEdge, ElkNode } from 'elkjs/lib/elk-api'
import { labelSize, labelText, LABEL_HEIGHT } from './nodeSize'
import type { ChartEdge, ChartLayout, ChartNodeBox, LevelInput, NodeSizeFn } from './types'

const LAYER_GAP = 90
const LABEL_MARGIN = 24 // room between a label and each end of its gap
const LABEL_LIFT = 4 // label rests this far above its line
const LANE_FIRST = LABEL_HEIGHT + 16 // below the lowest node, so a label fits between node and lane
const LANE_STEP = LABEL_HEIGHT + 16

// Left to right. Text order breaks ties, so equal input gives equal output. Walking in text order reverses the
// link that closes a cycle (greedy reverses the wrong one and scrambles the row).
const OPTIONS = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.layered.cycleBreaking.strategy': 'DFS_NODE_ORDER',
  'elk.layered.spacing.nodeNodeBetweenLayers': String(LAYER_GAP),
  'elk.spacing.nodeNode': '50',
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
  const edges = links.map((l) => {
    const count = l.count ?? 1
    const label = labelText(l.kind, count)
    return { id: `${l.from}>${l.to}>${l.kind}`, from: l.from, to: l.to, label, size: labelSize(label), certainty: l.certainty, count }
  })

  const root: ElkNode = {
    id: 'root',
    layoutOptions: OPTIONS,
    children: level.nodes.map((n) => ({ id: n.id, ...sizes(n) })),
    edges: edges.map((e) => ({
      id: e.id,
      sources: [e.from],
      targets: [e.to],
      // ELK gives a label its own layer with a full gap on each side; shrink the width so the ends sit
      // max(2 gaps, label + 2 margins) apart. Text must be non-empty or ELK's JSON import drops the label.
      labels: [{ id: `${e.id}:label`, text: ' ', width: Math.max(0, e.size.width - 2 * (LAYER_GAP - LABEL_MARGIN)), height: e.size.height }],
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
  const back = edges.filter(isBack).sort((a, b) => span(boxes, a) - span(boxes, b))
  const slots = bottomSlots(back, boxes)

  const out: ChartEdge[] = edges.map((e) => {
    const base = { id: e.id, from: e.from, to: e.to, label: e.label, certainty: e.certainty, count: e.count }
    const lane = back.indexOf(e)
    if (lane >= 0) {
      const sx = slots.get(`${e.id}:from`)!
      const tx = slots.get(`${e.id}:to`)!
      const laneY = bottom + LANE_FIRST + lane * LANE_STEP
      const [s, t] = [boxes.get(e.from)!, boxes.get(e.to)!]
      const points = [{ x: sx, y: s.y + s.height }, { x: sx, y: laneY }, { x: tx, y: laneY }, { x: tx, y: t.y + t.height }]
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

  return normalise([...boxes.values()], out)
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
