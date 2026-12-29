import ELK from 'elkjs/lib/elk.bundled.js'
import { describe, expect, it } from 'vitest'
import { compileSource } from '../language/compileSource'
import { ElkLayoutEngine } from './ElkLayoutEngine'
import type { Box, LayoutEngine, LayoutGraph } from './LayoutGraph'
import { LayoutGraphBuilder, labelSize } from './LayoutGraphBuilder'
import { LayoutScheduler } from './LayoutScheduler'
import { portCopies } from './PortCopies'
import { NodeSizes } from './NodeSizes'
const PROGRAM = `
user Customer
database Users
component Auth {
  in credentials : string
  out token : string
  env HOME
  throws Bad
  var attempts : number
  inside {
    box Check
    box Other
    frame Group contains Check, Other
    self.credentials -> Check
    self.HOME -> Check
    Check -> Other
    Other -> self.token
    Other -> self.Bad
  }
}
diagram Main {
  Customer -> Auth.credentials
  Auth.token -> Users
}
`
const workspace = () => compileSource(PROGRAM).workspace!
const authDefinition = () => workspace().resources.all.find((r) => r.name === 'Auth')!.definition!
const engine = () => new ElkLayoutEngine(new ELK())
const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
describe('LayoutGraphBuilder', () => {
  const builder = new LayoutGraphBuilder(new NodeSizes())
  it('turns a top-level diagram into placements and edges in diagram order', () => {
    const graph = builder.build(workspace().root, null)
    expect(graph.nodes.map((n) => n.kind)).toEqual(['placement', 'placement', 'placement'])
    expect(graph.edges).toHaveLength(2)
  })
  it('nests frame members under the frame and pins ports to the first and last layers', () => {
    const def = authDefinition()
    const graph = builder.build(def.diagram, def)
    const frame = graph.nodes.find((n) => n.kind === 'frame')!
    expect(frame.children.map((c) => c.kind)).toEqual(['box', 'box'])
    expect(graph.nodes.filter((n) => n.kind === 'box')).toEqual([])
    const layerOf = (role: string) => graph.nodes.find((n) => n.kind === 'port' && def.portRole(n.id) === role)?.layer
    expect([layerOf('input'), layerOf('environment'), layerOf('output'), layerOf('exception')]).toEqual(['first', 'first', 'last', 'last'])
  })
  it('uses a measured size over the default', () => {
    const sizes = new NodeSizes()
    const ws = workspace()
    const id = ws.root.placements[0].id
    sizes.report(id, { width: 321, height: 77 })
    expect(new LayoutGraphBuilder(sizes).build(ws.root, null).nodes[0].size).toEqual({ width: 321, height: 77 })
  })
  it('routes a link from the measured spot of its handle, so the line leaves on the row it is drawn on', async () => {
    const sizes = new NodeSizes()
    const ws = workspace()
    const link = ws.root.links[1]
    sizes.report(link.sourceId, { width: 200, height: 100 }, [{ id: link.sourcePortId, type: 'source', side: 'right', x: 200, y: 80 }])
    const graph = new LayoutGraphBuilder(sizes).build(ws.root, null)
    const edge = graph.edges[1]
    expect(edge.source).toBe(`${link.sourceId}|source|${link.sourcePortId}`)
    // No spot is known for the target yet, so that end attaches to the node.
    expect(edge.target).toBe(link.targetId)
    const result = await engine().layout(graph)
    const [start, from] = [result.routes!.get(link.id)!.points[0], result.get(link.sourceId)!]
    expect(start).toEqual({ x: from.x + 200, y: from.y + 80 })
  })
})
describe('port copies', () => {
  const source = `component C {
  out problems : string
  inside {
    box A
    box B
    box D
    A -> self.problems
    B -> self.problems
    D -> self.problems
  }
}
diagram Main { use C }`
  const def = () => compileSource(source).workspace!.resources.all.find((r) => r.name === 'C')!.definition!
  it('gives each link after the first its own copy of the port it ends on', () => {
    const d = def()
    const { targetOf, copies } = portCopies(d.diagram, d)
    const port = d.portPlacements.find((n) => d.portRole(n.id) === 'output')!.id
    const [first, second, third] = d.diagram.links
    expect(copies.map((c) => c.of)).toEqual([port, port])
    expect(targetOf.has(first.id)).toBe(false)
    expect(targetOf.get(second.id)).not.toBe(targetOf.get(third.id))
  })
  it('lays the copies out as nodes of their own', async () => {
    const d = def()
    const graph = new LayoutGraphBuilder(new NodeSizes()).build(d.diagram, d)
    const result = await engine().layout(graph)
    const ports = graph.nodes.filter((n) => n.kind === 'port' && n.layer === 'last')
    expect(ports).toHaveLength(3)
    expect(new Set(graph.edges.map((e) => e.target)).size).toBe(3)
    expect(new Set(ports.map((p) => result.get(p.id)!.y)).size).toBe(3)
  })
})
describe('NodeSizes', () => {
  it('notifies only when a size really changes', () => {
    const sizes = new NodeSizes()
    let calls = 0
    sizes.subscribe(() => calls++)
    sizes.report('a', { width: 10, height: 10 })
    sizes.report('a', { width: 10.2, height: 9.8 })
    sizes.report('a', { width: 30, height: 10 })
    expect(calls).toBe(2)
  })
})
describe('ElkLayoutEngine', () => {
  const builder = new LayoutGraphBuilder(new NodeSizes())
  it('places every node without overlap, from left to right along the links', async () => {
    const ws = workspace()
    const result = await engine().layout(builder.build(ws.root, null))
    const [customer, auth, users] = ws.root.placements.map((p) => result.get(p.id)!)
    expect(result.size).toBe(3)
    expect(customer.x).toBeLessThan(auth.x)
    expect(auth.x).toBeLessThan(users.x)
    expect(overlaps(customer, auth) || overlaps(auth, users)).toBe(false)
  })
  it('keeps inputs in the first column, outputs in the last, and members inside their frame', async () => {
    const def = authDefinition()
    const result = await engine().layout(builder.build(def.diagram, def))
    const portBox = (role: string) => result.get(def.portPlacements.find((n) => def.portRole(n.id) === role)!.id)!
    const frame = result.get(def.diagram.shapes.find((s) => s.kind === 'frame')!.id)!
    const members = def.diagram.shapes.filter((s) => s.kind === 'box').map((s) => result.get(s.id)!)
    expect(portBox('input').x).toBeLessThan(frame.x)
    expect(portBox('output').x).toBeGreaterThan(frame.x + frame.width - 1)
    for (const m of members) {
      expect(m.x).toBeGreaterThanOrEqual(frame.x)
      expect(m.y).toBeGreaterThanOrEqual(frame.y)
      expect(m.x + m.width).toBeLessThanOrEqual(frame.x + frame.width)
      expect(m.y + m.height).toBeLessThanOrEqual(frame.y + frame.height)
    }
  })
  it('gives the same layout for the same diagram', async () => {
    const def = authDefinition()
    const a = await engine().layout(builder.build(def.diagram, def))
    const b = await engine().layout(builder.build(authDefinition().diagram, authDefinition()))
    expect([...b]).toEqual([...a])
  })
  // The chart draws a link's name at the midpoint of the line, so the gap must hold the label with room to spare.
  it('leaves room for a link name between its ends, and no more than it needs', async () => {
    const node = (id: string) => ({ id, kind: 'box' as const, size: { width: 100, height: 50 }, layer: null, children: [] })
    const gapFor = async (name: string) => {
      const graph = { nodes: [node('a'), node('b')], edges: [{ id: 'e', source: 'a', target: 'b', label: labelSize(name) }] }
      const result = await engine().layout(graph)
      return result.get('b')!.x - (result.get('a')!.x + result.get('a')!.width)
    }
    const long = labelSize('a rather long link name')!
    expect(await gapFor('a rather long link name')).toBeCloseTo(long.width + 48, 0)
    expect(await gapFor('submits')).toBeCloseTo(180, 0)
  })
  it('leaves the same room for a link name between two members of a frame', async () => {
    const box = (id: string) => ({ id, kind: 'box' as const, size: { width: 100, height: 50 }, layer: null, children: [] })
    const frame = { id: 'f', kind: 'frame' as const, size: { width: 0, height: 0 }, layer: null, children: [box('a'), box('b')] }
    const graph = { nodes: [frame], edges: [{ id: 'e', source: 'a', target: 'b', label: labelSize('submits') }] }
    const result = await engine().layout(graph)
    expect(result.get('b')!.x - (result.get('a')!.x + result.get('a')!.width)).toBeCloseTo(180, 0)
  })
  it('sizes a label from its text and gives none to an unnamed link', () => {
    expect(labelSize('')).toBeNull()
    expect(labelSize('submits')!.width).toBeLessThan(labelSize('submits a request')!.width)
  })
  it('returns nothing for an empty diagram', async () => {
    expect((await engine().layout({ nodes: [], edges: [] })).size).toBe(0)
  })
})
describe('LayoutScheduler', () => {
  type Timer = { fn: () => void; ms: number }
  function setup(layout: LayoutEngine['layout']) {
    const timers: (Timer | null)[] = []
    const scheduler = {
      set: (fn: () => void, ms: number) => (timers.push({ fn, ms }) - 1) as unknown as ReturnType<typeof setTimeout>,
      cancel: (h: ReturnType<typeof setTimeout>) => void (timers[h as unknown as number] = null),
    }
    const calls: LayoutGraph[] = []
    const eng: LayoutEngine = { layout: (g) => (calls.push(g), layout(g)) }
    const layoutScheduler = new LayoutScheduler(new LayoutGraphBuilder(new NodeSizes()), eng, scheduler, 200)
    return { layoutScheduler, timers, calls, fire: () => timers.forEach((t) => t?.fn()) }
  }
  const target = () => {
    const ws = workspace()
    return { diagram: ws.root, owner: null }
  }
  const flush = () => new Promise((r) => setTimeout(r, 0))
  it('waits for a quiet moment and runs once for a burst of requests', async () => {
    const { layoutScheduler, timers, calls, fire } = setup(async () => new Map())
    const t = target()
    layoutScheduler.request(t)
    layoutScheduler.request(t)
    layoutScheduler.request(t)
    expect(timers.filter(Boolean)).toHaveLength(1)
    expect(timers.find(Boolean)!.ms).toBe(200)
    fire()
    await flush()
    expect(calls).toHaveLength(1)
    expect(layoutScheduler.resultFor(t.diagram.id)).toBeDefined()
  })
  it('runs at once when asked to', async () => {
    const { layoutScheduler, calls } = setup(async () => new Map())
    layoutScheduler.request(target(), true)
    await flush()
    expect(calls).toHaveLength(1)
  })
  it('drops a result that a newer request has replaced', async () => {
    const pending: ((r: Map<string, Box>) => void)[] = []
    const { layoutScheduler } = setup(() => new Promise((resolve) => pending.push(resolve)))
    const t = target()
    layoutScheduler.request(t, true)
    layoutScheduler.request(t, true)
    pending[0](new Map([['old', { x: 0, y: 0, width: 1, height: 1 }]]))
    await flush()
    expect(layoutScheduler.resultFor(t.diagram.id)).toBeUndefined()
    pending[1](new Map([['new', { x: 0, y: 0, width: 1, height: 1 }]]))
    await flush()
    expect([...layoutScheduler.resultFor(t.diagram.id)!.keys()]).toEqual(['new'])
  })
  it('keeps the old result and reports the error when layout fails, then clears it on success', async () => {
    let fail = false
    const { layoutScheduler } = setup(async () => {
      if (fail) throw new Error('boom')
      return new Map([['a', { x: 0, y: 0, width: 1, height: 1 }]])
    })
    const t = target()
    layoutScheduler.request(t, true)
    await flush()
    fail = true
    layoutScheduler.request(t, true)
    await flush()
    expect(layoutScheduler.error).toBe('boom')
    expect(layoutScheduler.resultFor(t.diagram.id)).toBeDefined()
    fail = false
    layoutScheduler.request(t, true)
    await flush()
    expect(layoutScheduler.error).toBeNull()
  })
  it('forgets every result on reset', async () => {
    const { layoutScheduler } = setup(async () => new Map())
    const t = target()
    layoutScheduler.request(t, true)
    await flush()
    layoutScheduler.reset()
    expect(layoutScheduler.resultFor(t.diagram.id)).toBeUndefined()
  })
})
