import ELK from 'elkjs/lib/elk.bundled.js'
import { beforeAll, describe, expect, it } from 'vitest'
import type { FactLink, FactNode } from '../facts/types'
import { assignLayers, fastLayout } from './fastLayout'
import { linksThroughOtherNodes, routeCrosses } from './linkCrossings'
import { layoutLevel, setLayoutElk } from './layoutLevel'
import { nodeSize } from './nodeSize'
import type { LevelInput } from './types'

const node = (id: string): FactNode => ({
  id, kind: 'function', name: id, parent: 'root', file: 'a.rs', lines: [1, 1], visibility: 'pub', attrs: [], isTest: false, doc: null, data: {},
})
const link = (from: string, to: string): FactLink => ({ from, to, kind: 'calls', certainty: 'proven', file: 'a.rs', line: 1 })

// Same generator as scripts/bench-elk.mjs: mostly short forward links, some random ones (so cycles occur).
function synthetic(n: number, per: number): LevelInput {
  let seed = 7
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296)
  const links: FactLink[] = []
  for (let i = 0; i < n * per; i++) {
    const a = Math.floor(rnd() * n)
    const b = rnd() < 0.7 ? Math.min(n - 1, a + 1 + Math.floor(rnd() * 12)) : Math.floor(rnd() * n)
    if (a !== b) links.push(link(`n${a}`, `n${b}`))
  }
  return { nodes: Array.from({ length: n }, (_, i) => node(`n${i}`)), links }
}

describe('assignLayers', () => {
  it('puts a chain in rising layers and ignores the link that closes a cycle', () => {
    const l = assignLayers(['a', 'b', 'c'], [{ id: '1', from: 'a', to: 'b' }, { id: '2', from: 'b', to: 'c' }, { id: '3', from: 'c', to: 'a' }])
    expect([l.get('a'), l.get('b'), l.get('c')]).toEqual([0, 1, 2])
  })
})

describe('layoutLevel on big levels', () => {
  beforeAll(() => setLayoutElk(new ELK()))

  it('lays out 400 nodes with 1200 links in under 3 s, without overlapping nodes, near 1.6:1', async () => {
    const lv = synthetic(400, 3)
    const t = performance.now()
    const out = await layoutLevel(lv, nodeSize)
    const ms = performance.now() - t
    console.log(`fast layout 400 nodes: ${Math.round(ms)} ms, ${out.edges.length} links, ${Math.round(out.width)}x${Math.round(out.height)}`)
    expect(ms).toBeLessThan(3000)
    expect(out.nodes).toHaveLength(400)
    const xs = [...out.nodes].sort((a, b) => a.x - b.x)
    for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length && xs[j].x < xs[i].x + xs[i].width; j++) {
      const [a, b] = [xs[i], xs[j]]
      expect(a.y < b.y + b.height && b.y < a.y + a.height, `${a.id} overlaps ${b.id}`).toBe(false)
    }
    expect(out.width / out.height).toBeLessThan(4)
    expect(out.edges.every((e) => e.labelBox)).toBe(true)
    // Straight lines between the same end points are the before; the routed links are the after.
    const straight = out.edges.filter((e) => routeCrosses([e.points[0], e.points[e.points.length - 1]], out.nodes.filter((n) => n.id !== e.from && n.id !== e.to))).length
    const routed = linksThroughOtherNodes(out)
    console.log(`links through other nodes: straight ${straight} of ${out.edges.length}, routed ${routed}`)
    expect(routed).toBeLessThan(straight / 4)
  })

  // Real case (anyhow `error`, 36 nodes): mostly impl blocks of a few types with few links between them was a flat strip
  // fitted at 0.29 on a 1280x800 canvas. Packed, it fits at 0.5 or more, and each impl shares its type's column.
  it('packs a level of types and their impls near 1.6:1 with impls in their type column', async () => {
    const nodes: FactNode[] = []
    for (let t = 0; t < 6; t++) {
      nodes.push({ ...node(`T${t}`), kind: 'struct' })
      for (let i = 0; i < 5; i++) nodes.push({ ...node(`impl${t}_${i}`), kind: 'impl', name: `T${t} as Trait${i}`, data: { target: `T${t}`, trait: `Trait${i}` } })
    }
    const links = Array.from({ length: 6 }, (_, t) => link(`impl${t}_0`, `T${(t + 1) % 6}`))
    const chosen = await layoutLevel({ nodes, links }, nodeSize)
    expect(Math.min(1, 1280 / chosen.width, 800 / chosen.height)).toBeGreaterThanOrEqual(0.5)
    const out = fastLayout(nodes.map((n) => ({ id: n.id, ...nodeSize(n), group: (n.data as { target?: string }).target })), links.map((l, i) => ({ id: String(i), from: l.from, to: l.to })))
    expect(out.width / out.height).toBeGreaterThan(1)
    expect(out.width / out.height).toBeLessThan(2.4)
    const box = new Map(out.nodes.map((n) => [n.id, n]))
    const sameColumn = nodes.filter((n) => n.kind === 'impl').filter((n) => {
      const [a, b] = [box.get(n.id)!, box.get((n.data as { target: string }).target)!]
      return a.x < b.x + b.width && b.x < a.x + a.width
    }).length
    expect(sameColumn).toBeGreaterThanOrEqual(20) // of 30; a group may wrap to the next column
  })
})
