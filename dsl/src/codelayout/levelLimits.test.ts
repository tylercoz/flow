import { describe, expect, it } from 'vitest'
import type { FactLink, FactNode } from '../facts/types'
import { capLevel, gridLayout, MAX_GRID_NODES, MAX_LEVEL_LINKS, MAX_LEVEL_NODES, mergedPairCount, withTimeout } from './levelLimits'
import { nodeSize } from './nodeSize'

const node = (id: string): FactNode => ({ id, kind: 'function', name: id, parent: 'root', file: 'a.rs', lines: [1, 1], visibility: 'pub', attrs: [], isTest: false, doc: null, data: {} })
const link = (from: string, to: string, kind = 'calls'): FactLink => ({ from, to, kind, certainty: 'proven', file: 'a.rs', line: 1 })
const nodes = (n: number) => Array.from({ length: n }, (_, i) => node(`n${i}`))

describe('capLevel', () => {
  it('leaves a small level alone', () => {
    const level = { nodes: nodes(5), links: [link('n0', 'n1')] }
    expect(capLevel(level)).toEqual({ level, notice: null })
  })

  it('counts a pair once however many kinds link it', () => {
    expect(mergedPairCount({ nodes: nodes(2), links: [link('n0', 'n1'), link('n0', 'n1', 'uses type'), link('n0', 'n0')] })).toBe(1)
  })

  it('keeps the most linked nodes when a level with links has too many nodes', () => {
    const all = nodes(MAX_LEVEL_NODES + 50)
    // The last node is the hub: linked to ten others, so it must survive the cut.
    const links = Array.from({ length: 10 }, (_, i) => link('n0', `n${MAX_LEVEL_NODES + 49 - i}`))
    const cap = capLevel({ nodes: all, links })
    expect(cap.level.nodes).toHaveLength(MAX_LEVEL_NODES)
    expect(cap.level.nodes.map((n) => n.id)).toContain('n0')
    expect(cap.level.links).toHaveLength(10)
    expect(cap.notice).toContain(`Level too big (${MAX_LEVEL_NODES + 50} nodes`)
  })

  it('allows a bigger level when nothing is linked, and caps it at the grid limit', () => {
    expect(capLevel({ nodes: nodes(MAX_GRID_NODES), links: [] }).notice).toBeNull()
    const cap = capLevel({ nodes: nodes(MAX_GRID_NODES + 5), links: [] })
    expect(cap.level.nodes).toHaveLength(MAX_GRID_NODES)
    expect(cap.notice).toContain('too big')
  })

  it('drops every link when the merged count is over the limit', () => {
    const n = 120
    const ids = nodes(n)
    const links: FactLink[] = []
    for (let i = 0; i < n && links.length <= MAX_LEVEL_LINKS; i++) for (let j = 0; j < n; j++) if (i !== j) links.push(link(`n${i}`, `n${j}`))
    const cap = capLevel({ nodes: ids, links })
    expect(cap.level.links).toEqual([])
    expect(cap.notice).toContain('too many links')
  })
})

describe('gridLayout', () => {
  it('places every node once without overlap', () => {
    const level = { nodes: nodes(50), links: [] }
    const g = gridLayout(level, nodeSize)
    expect(g.nodes).toHaveLength(50)
    expect(new Set(g.nodes.map((b) => `${b.x},${b.y}`)).size).toBe(50)
    expect(g.nodes.every((b) => b.x + b.width <= g.width && b.y + b.height <= g.height)).toBe(true)
  })
})

describe('withTimeout', () => {
  it('rejects with the reason when the work throws', async () => {
    await expect(withTimeout(Promise.reject(new RangeError('Maximum call stack size exceeded')), 1000)).rejects.toThrow('Layout failed: Maximum call stack size exceeded')
  })
  it('rejects when the work is too slow', async () => {
    await expect(withTimeout(new Promise(() => undefined), 10)).rejects.toThrow('Layout took longer than 0.01 s')
  })
})
