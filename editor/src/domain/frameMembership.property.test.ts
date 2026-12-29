import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { frameMemberIds } from '../view/frameSelection'
import type { Position, Size } from './NodeBounds'
import { Workspace } from './Workspace'

// Feature: feature-batch-1, Property 19: Frame membership
// **Validates: Requirements 35.2, 35.3, 35.4, 35.5**

const int = (min: number, max: number) => fc.integer({ min, max })
const nodeArb = fc.record({
  isDatabase: fc.boolean(),
  x: int(-300, 300),
  y: int(-300, 300),
  width: int(10, 120),
  height: int(10, 120),
})
const scenarioArb = fc.record({
  frame: fc.record({ x: int(-200, 200), y: int(-200, 200), width: int(20, 300), height: int(20, 300) }),
  nodes: fc.array(nodeArb, { maxLength: 8 }),
  vector: fc.record({ x: int(-500, 500), y: int(-500, 500) }),
  pick: fc.nat(),
})

type Scenario = typeof scenarioArb extends fc.Arbitrary<infer T> ? T : never

function build(s: Scenario) {
  let n = 0
  const workspace = Workspace.empty({ next: () => `id${++n}` })
  const diagram = workspace.root
  const sizes = new Map<string, Size>()
  const frame = diagram.addShape('frame', 'f', { x: s.frame.x, y: s.frame.y })
  sizes.set(frame.id, { width: s.frame.width, height: s.frame.height })
  const ids = s.nodes.map((spec, i) => {
    const at = { x: spec.x, y: spec.y }
    const id = spec.isDatabase
      ? workspace.createPlacedResource(diagram, { kind: 'database', name: `d${i}` }, at).id
      : diagram.addShape('box', `b${i}`, at).id
    sizes.set(id, { width: spec.width, height: spec.height })
    return id
  })
  const sizeOf = (id: string) => sizes.get(id)!
  const posOf = (id: string): Position => (diagram.placement(id) ?? diagram.shape(id))!.position
  const centreInside = (id: string) => {
    const p = posOf(id)
    const z = sizeOf(id)
    const f = posOf(frame.id)
    const fz = sizeOf(frame.id)
    const cx = p.x + z.width / 2
    const cy = p.y + z.height / 2
    return cx >= f.x && cx <= f.x + fz.width && cy >= f.y && cy <= f.y + fz.height
  }
  return { diagram, frame, ids, sizeOf, posOf, centreInside }
}

describe('frame membership', () => {
  it('Property 19: members are the nodes centred inside, move with the frame, and stay when the frame is deleted', () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const { diagram, frame, ids, sizeOf, posOf, centreInside } = build(s)
        diagram.refreshFrames(sizeOf)
        const expected = ids.filter(centreInside)
        expect([...frame.members].sort()).toEqual([...expected].sort())

        // Move the frame together with the selection the view would drag.
        const before = new Map(ids.map((id) => [id, posOf(id)]))
        const dragged = frameMemberIds(frame.id, (id) => diagram.shape(id)?.members ?? [])
        expect([...dragged].sort()).toEqual([...frame.members].sort())
        const fp = posOf(frame.id)
        const moves = new Map<string, Position>([[frame.id, { x: fp.x + s.vector.x, y: fp.y + s.vector.y }]])
        for (const id of dragged) moves.set(id, { x: before.get(id)!.x + s.vector.x, y: before.get(id)!.y + s.vector.y })
        const oldMembers = [...frame.members]
        diagram.moveNodes(moves)
        diagram.refreshFrames(sizeOf)
        for (const id of oldMembers) {
          expect(posOf(id)).toEqual({ x: before.get(id)!.x + s.vector.x, y: before.get(id)!.y + s.vector.y })
          expect(frame.members).toContain(id)
        }
        // Non-members stayed put, but the frame may now cover some of them.
        expect([...frame.members].sort()).toEqual(ids.filter(centreInside).sort())

        // Deleting the frame keeps every former member where it was.
        const members = [...frame.members]
        const positions = new Map(members.map((id) => [id, posOf(id)]))
        diagram.removeShape(frame.id)
        for (const id of members) {
          expect(diagram.placement(id) ?? diagram.shape(id)).toBeDefined()
          expect(posOf(id)).toEqual(positions.get(id))
        }
        expect(ids.every((id) => diagram.placement(id) ?? diagram.shape(id))).toBe(true)
      }),
      { numRuns: 100 },
    )
  })

  it('Property 19: dragging a node out removes it from members and dragging one in adds it', () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const { diagram, frame, ids, sizeOf, posOf } = build(s)
        if (ids.length === 0) return
        diagram.refreshFrames(sizeOf)
        const id = ids[s.pick % ids.length]
        const wasMember = frame.members.includes(id)
        if (wasMember) {
          diagram.moveNodes(new Map([[id, { x: 100000, y: 100000 }]]))
          diagram.refreshFrames(sizeOf)
          expect(frame.members).not.toContain(id)
        }
        // Place the node's centre on the frame's centre.
        const fp = posOf(frame.id)
        const fz = sizeOf(frame.id)
        const z = sizeOf(id)
        diagram.moveNodes(new Map([[id, { x: fp.x + fz.width / 2 - z.width / 2, y: fp.y + fz.height / 2 - z.height / 2 }]]))
        diagram.refreshFrames(sizeOf)
        expect(frame.members).toContain(id)
      }),
      { numRuns: 100 },
    )
  })
})
