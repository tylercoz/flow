import ELK from 'elkjs/lib/elk.bundled.js'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ElkLayoutEngine } from './ElkLayoutEngine'
import type { Box, LayoutGraph, LayoutNode } from './LayoutGraph'
const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
// n nodes with random sizes; the first `inFrame` of them sit in one frame; random links (every other one labelled), layer pins and a few loops.
const graphArb: fc.Arbitrary<LayoutGraph> = fc
  .record({
    sizes: fc.array(fc.record({ width: fc.integer({ min: 20, max: 220 }), height: fc.integer({ min: 20, max: 140 }) }), { minLength: 1, maxLength: 9 }),
    layers: fc.array(fc.constantFrom(null, null, null, 'first' as const, 'last' as const), { minLength: 9, maxLength: 9 }),
    inFrame: fc.nat({ max: 4 }),
    links: fc.array(fc.tuple(fc.nat({ max: 8 }), fc.nat({ max: 8 })), { maxLength: 14 }),
  })
  .map(({ sizes, layers, inFrame, links }) => {
    const leaves: LayoutNode[] = sizes.map((size, i) => ({ id: `n${i}`, kind: 'box', size, layer: layers[i], children: [] }))
    const members = leaves.slice(0, inFrame >= 2 ? Math.min(inFrame, leaves.length) : 0)
    const frame: LayoutNode[] = members.length ? [{ id: 'f', kind: 'frame', size: { width: 1, height: 1 }, layer: null, children: members.map((m) => ({ ...m, layer: null })) }] : []
    const top = [...frame, ...leaves.slice(members.length)]
    // The domain only lets an input start links and an output end them, which is what ELK demands of pinned nodes.
    const pinned = (i: number) => (i < members.length ? null : layers[i])
    const edges = links
      .filter(([a, b]) => a < leaves.length && b < leaves.length && a !== b && pinned(a) !== 'last' && pinned(b) !== 'first')
      .map(([a, b], i) => ({ id: `e${i}`, source: `n${a}`, target: `n${b}`, label: i % 2 ? { width: 40 + i * 10, height: 24 } : null }))
    return { nodes: top, edges }
  })
describe('ElkLayoutEngine properties', () => {
  // Feature: flow-dsl, Property 5: No overlap
  // **Validates: Requirements 13.1, 13.2**
  it('places siblings without overlap, members inside their frame, and repeats itself', async () => {
    await fc.assert(
      fc.asyncProperty(graphArb, async (graph) => {
        const engine = new ElkLayoutEngine(new ELK())
        const result = await engine.layout(graph)
        const siblingsOf = (nodes: LayoutNode[]): void => {
          const boxes = nodes.map((n) => result.get(n.id)!)
          boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false)))
          for (const n of nodes) {
            const frame = result.get(n.id)!
            for (const c of n.children) {
              const box = result.get(c.id)!
              expect(box.x).toBeGreaterThanOrEqual(frame.x - 0.01)
              expect(box.y).toBeGreaterThanOrEqual(frame.y - 0.01)
              expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width + 0.01)
              expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height + 0.01)
            }
            siblingsOf(n.children)
          }
        }
        siblingsOf(graph.nodes)
        const again = await new ElkLayoutEngine(new ELK()).layout(graph)
        expect([...again]).toEqual([...result])
      }),
      { numRuns: 40 },
    )
  }, 60_000)
  it('lets a node pinned first sit left of one pinned last', async () => {
    const graph: LayoutGraph = {
      nodes: [
        { id: 'a', kind: 'port', size: { width: 50, height: 30 }, layer: 'last', children: [] },
        { id: 'b', kind: 'box', size: { width: 50, height: 30 }, layer: null, children: [] },
        { id: 'c', kind: 'port', size: { width: 50, height: 30 }, layer: 'first', children: [] },
      ],
      edges: [{ id: 'e', source: 'c', target: 'a', label: null }],
    }
    const result = await new ElkLayoutEngine(new ELK()).layout(graph)
    expect(result.get('c')!.x).toBeLessThan(result.get('a')!.x)
  })
})
