// Usage: node scripts/bench-elk.mjs <nodes> <linksPerNode> <variant>   (one size per process; keep nodes <= 400)
import ELK from 'elkjs/lib/elk.bundled.js'

const [n, per, variant = 'base'] = [Number(process.argv[2] ?? 100), Number(process.argv[3] ?? 2), process.argv[4] ?? 'base']
if (n > 400) throw new Error('max 400 nodes')
let seed = 7
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296)
const BASE = {
  'elk.algorithm': 'layered', 'elk.direction': 'RIGHT',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.layered.cycleBreaking.strategy': 'DFS_NODE_ORDER',
  'elk.layered.spacing.nodeNodeBetweenLayers': '90', 'elk.spacing.nodeNode': '60',
  'elk.edgeRouting': 'ORTHOGONAL', 'elk.spacing.edgeNode': '24', 'elk.layered.spacing.edgeNodeBetweenLayers': '24',
  'elk.spacing.edgeEdge': '14', 'elk.layered.spacing.edgeEdgeBetweenLayers': '14',
  'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP', 'elk.layered.thoroughness': '10', 'elk.spacing.componentComponent': '60',
}
const VARIANTS = {
  base: {},
  fast: { 'elk.layered.thoroughness': '1', 'elk.edgeRouting': 'POLYLINE', 'elk.layered.nodePlacement.strategy': 'SIMPLE' },
  fastOrtho: { 'elk.layered.thoroughness': '1', 'elk.layered.nodePlacement.strategy': 'SIMPLE' },
  linseg: { 'elk.layered.thoroughness': '1', 'elk.edgeRouting': 'POLYLINE', 'elk.layered.nodePlacement.strategy': 'LINEAR_SEGMENTS' },
  nolabel: { 'elk.layered.thoroughness': '1', 'elk.edgeRouting': 'POLYLINE', 'elk.layered.nodePlacement.strategy': 'SIMPLE', nolabel: '1' },
  nolabelBK: { 'elk.layered.thoroughness': '1', 'elk.edgeRouting': 'POLYLINE', nolabel: '1' },
  wrap: { 'elk.layered.thoroughness': '1', 'elk.edgeRouting': 'POLYLINE', 'elk.layered.nodePlacement.strategy': 'SIMPLE', 'elk.layered.wrapping.strategy': 'MULTI_EDGE', 'elk.layered.wrapping.multiEdge.improveCuts': 'false', 'elk.aspectRatio': '1.6' },
}
const opts = { ...BASE, ...VARIANTS[variant] }
const noLabel = opts.nolabel
delete opts.nolabel
const children = Array.from({ length: n }, (_, i) => ({ id: `n${i}`, width: 150, height: 40 }))
const seen = new Set()
const edges = []
for (let i = 0; i < n * per; i++) {
  const a = Math.floor(rnd() * n)
  const b = rnd() < 0.7 ? Math.min(n - 1, a + 1 + Math.floor(rnd() * 12)) : Math.floor(rnd() * n)
  if (a === b || seen.has(`${a}>${b}`)) continue
  seen.add(`${a}>${b}`)
  edges.push({ id: `e${i}`, sources: [`n${a}`], targets: [`n${b}`], ...(noLabel ? {} : { labels: [{ id: `l${i}`, text: ' ', width: 40, height: 18 }] }) })
}
const t = Date.now()
const out = await new ELK().layout({ id: 'root', layoutOptions: opts, children, edges })
console.log(JSON.stringify({ n, links: edges.length, variant, ms: Math.round(Date.now() - t), w: Math.round(out.width), h: Math.round(out.height) }))
