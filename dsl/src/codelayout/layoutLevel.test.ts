import ELK from 'elkjs/lib/elk.bundled.js'
import { beforeAll, describe, expect, it } from 'vitest'
import type { FactLink, FactList, FactNode } from '../facts/types'
import { layoutLevel, setLayoutElk } from './layoutLevel'
import { linksThroughOtherNodes } from './linkCrossings'
import { levelOf } from './levelOf'
import { nodeSize } from './nodeSize'
import type { ChartLayout, LevelInput } from './types'

const node = (id: string, parent: string | null = 'root', kind = 'function'): FactNode => ({
  id, kind, name: id, parent, file: 'a.rs', lines: [1, 1], visibility: 'pub', attrs: [], isTest: false, doc: null, data: {},
})
const link = (from: string, to: string, kind = 'calls', extra: Partial<FactLink> = {}): FactLink => ({ from, to, kind, certainty: 'proven', file: 'a.rs', line: 1, ...extra })
const level = (ids: string[], pairs: [string, string, string?][]): LevelInput => ({ nodes: ids.map((i) => node(i)), links: pairs.map(([a, b, k]) => link(a, b, k)) })

type Rect = { x: number; y: number; width: number; height: number }
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const onBox = (p: { x: number; y: number }, b: Rect, tol = 1) =>
  p.x >= b.x - tol && p.x <= b.x + b.width + tol && p.y >= b.y - tol && p.y <= b.y + b.height + tol &&
  (Math.abs(p.x - b.x) <= tol || Math.abs(p.x - b.x - b.width) <= tol || Math.abs(p.y - b.y) <= tol || Math.abs(p.y - b.y - b.height) <= tol)
// Axis-aligned segments only cross a rect when they pass through its interior; ELK's slanted ones are sampled.
const crosses = (a: { x: number; y: number }, b: { x: number; y: number }, r: Rect) => {
  for (let i = 0; i <= 40; i++) {
    const p = { x: a.x + ((b.x - a.x) * i) / 40, y: a.y + ((b.y - a.y) * i) / 40 }
    if (p.x > r.x && p.x < r.x + r.width && p.y > r.y && p.y < r.y + r.height) return true
  }
  return false
}

function check(out: ChartLayout) {
  const box = new Map(out.nodes.map((n) => [n.id, n]))
  for (const [i, a] of out.nodes.entries()) for (const b of out.nodes.slice(i + 1)) expect(overlap(a, b), `${a.id} overlaps ${b.id}`).toBe(false)
  for (const e of out.edges) {
    expect(e.points.length, e.id).toBeGreaterThanOrEqual(2)
    expect(onBox(e.points[0], box.get(e.from)!), `${e.id} start`).toBe(true)
    expect(onBox(e.points[e.points.length - 1], box.get(e.to)!), `${e.id} end`).toBe(true)
    const lb = e.labelBox
    expect(lb, e.id).not.toBeNull()
    for (const n of out.nodes) expect(overlap(lb!, n), `${e.id} label on ${n.id}`).toBe(false)
    for (let i = 1; i < e.points.length; i++) expect(crosses(e.points[i - 1], e.points[i], lb!), `${e.id} label on its line`).toBe(false)
    expect(lb!.x).toBeGreaterThanOrEqual(0)
    expect(lb!.y).toBeGreaterThanOrEqual(0)
  }
}

beforeAll(() => setLayoutElk(new ELK()))

describe('layoutLevel', () => {
  it('lays a chain left to right', async () => {
    const out = await layoutLevel(level(['a', 'b', 'c'], [['a', 'b'], ['b', 'c']]), nodeSize)
    check(out)
    const x = (id: string) => out.nodes.find((n) => n.id === id)!.x
    expect(x('a')).toBeLessThan(x('b'))
    expect(x('b')).toBeLessThan(x('c'))
  })

  it('loops a back link under the row and keeps the row in order', async () => {
    const out = await layoutLevel(level(['a', 'b', 'c'], [['a', 'b'], ['b', 'c'], ['c', 'a', 'returns']]), nodeSize)
    check(out)
    const x = (id: string) => out.nodes.find((n) => n.id === id)!.x
    expect(x('a')).toBeLessThan(x('b'))
    expect(x('b')).toBeLessThan(x('c'))
    const bottom = Math.max(...out.nodes.map((n) => n.y + n.height))
    const back = out.edges.find((e) => e.id === 'c>a>returns')!
    expect(Math.max(...back.points.map((p) => p.y))).toBeGreaterThan(bottom)
  })

  it('handles two-node loops, parallel kinds, a wide label, and merged counts', async () => {
    const lv = level(['a', 'b', 'd'], [['a', 'b'], ['a', 'b', 'a very long link kind name here'], ['b', 'a', 'a very long link kind name back'], ['a', 'd'], ['d', 'b']])
    lv.links[0] = { ...lv.links[0], count: 3 }
    const out = await layoutLevel(lv, nodeSize)
    check(out)
    // Parallel kinds share one line and one label; the counts add up.
    expect(out.edges.filter((e) => e.from === 'a' && e.to === 'b')).toHaveLength(1)
    expect(out.edges.find((e) => e.from === 'a' && e.to === 'b')!.label).toBe('calls, a very long link kind name here ×4')
  })

  it('keeps labels of a fan of links apart', async () => {
    const out = await layoutLevel(level(['h', 'a', 'b', 'c', 'd'], [['h', 'a', 'uses type'], ['h', 'b', 'uses type'], ['h', 'c', 'uses type'], ['h', 'd', 'uses type'], ['a', 'b', 'uses type']]), nodeSize)
    check(out)
    const labels = out.edges.map((e) => e.labelBox!)
    for (const [i, a] of labels.entries()) for (const b of labels.slice(i + 1)) expect(overlap(a, b)).toBe(false)
  })

  it('keeps every box apart for a wider graph', async () => {
    const ids = Array.from({ length: 12 }, (_, i) => `n${i}`)
    const pairs: [string, string][] = ids.flatMap((id, i) => [[id, ids[(i * 5 + 1) % 12]], [id, ids[(i * 7 + 3) % 12]]] as [string, string][]).filter(([a, b]) => a !== b)
    const out = await layoutLevel(level(ids, pairs), nodeSize)
    check(out)
    expect(linksThroughOtherNodes(out, 4)).toBe(0)
  })

  it('is the same twice', async () => {
    const lv = level(['a', 'b', 'c'], [['a', 'b'], ['c', 'a']])
    expect(await layoutLevel(lv, nodeSize)).toEqual(await layoutLevel(lv, nodeSize))
  })

  it('returns an empty layout for no nodes and ignores self and dangling links', async () => {
    expect(await layoutLevel({ nodes: [], links: [] }, nodeSize)).toEqual({ nodes: [], edges: [], width: 0, height: 0 })
    const out = await layoutLevel(level(['a'], [['a', 'a'], ['a', 'zz']]), nodeSize)
    expect(out.edges).toEqual([])
  })

  it('sizes a node by the longer of name and kind', () => {
    expect(nodeSize(node('a_very_long_function_name')).width).toBeGreaterThan(nodeSize(node('a')).width)
  })
})

describe('levelOf', () => {
  const list: FactList = {
    language: 'rust', root: 'root', problems: [],
    nodes: [node('root', null, 'crate'), node('m1', 'root', 'module'), node('m2', 'root', 'module'), node('m1::f', 'm1'), node('m1::g', 'm1'), node('m2::h', 'm2'), node('ext', null, 'external')],
    links: [link('m1::f', 'm2::h'), link('m1::g', 'm2::h'), link('m1::f', 'm1::g'), link('m1::f', 'ext'), link('m2::h', 'm1::f', 'uses', { certainty: 'approximate' })],
  }
  it('lifts cross-container links to the common level and merges them with counts', () => {
    const out = levelOf(list, 'root')
    expect(out.nodes.map((n) => n.id)).toEqual(['m1', 'm2', 'ext'])
    expect(out.links.map((l) => [l.from, l.to, l.kind, l.count])).toEqual([['m1', 'm2', 'calls', 2], ['m1', 'ext', 'calls', 1], ['m2', 'm1', 'uses', 1]])
  })
  it('shows only the inside of a module', () => {
    const out = levelOf(list, 'm1')
    expect(out.nodes.map((n) => n.id)).toEqual(['m1::f', 'm1::g'])
    expect(out.links.map((l) => [l.from, l.to])).toEqual([['m1::f', 'm1::g']])
  })
})
