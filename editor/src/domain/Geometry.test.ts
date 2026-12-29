import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { DomainError } from './DomainError'
import { align, distribute, FrameMembership, snapCentre, type NodeBox } from './Geometry'
import { Workspace } from './Workspace'

const box = (id: string, x: number, y: number, width = 10, height = 10): NodeBox => ({ id, x, y, width, height })
const nodes = [box('a', 0, 5, 10, 10), box('b', 30, 0, 20, 40), box('c', 100, 20, 10, 10)]

describe('align', () => {
  it('aligns each mode on one coordinate and leaves the other', () => {
    expect(align(nodes, 'left').get('c')).toEqual({ x: 0, y: 20 })
    expect(align(nodes, 'right').get('a')).toEqual({ x: 100, y: 5 })
    expect(align(nodes, 'top').get('c')).toEqual({ x: 100, y: 0 })
    expect(align(nodes, 'bottom').get('a')).toEqual({ x: 0, y: 30 })
    expect(align(nodes, 'centreH').get('a')).toEqual({ x: 50, y: 5 })
    expect(align(nodes, 'centreV').get('a')).toEqual({ x: 0, y: 15 })
  })
  it('is idempotent', () => {
    const arb = fc.array(fc.record({ x: fc.integer({ min: -500, max: 500 }), y: fc.integer({ min: -500, max: 500 }), width: fc.integer({ min: 1, max: 100 }), height: fc.integer({ min: 1, max: 100 }) }), { minLength: 2, maxLength: 6 })
    fc.assert(
      fc.property(arb, fc.constantFrom('left', 'right', 'top', 'bottom', 'centreH', 'centreV' as const), (raw, mode) => {
        const list = raw.map((r, i) => ({ ...r, id: String(i) }))
        const once = align(list, mode)
        const moved = list.map((n) => ({ ...n, ...once.get(n.id)! }))
        expect(align(moved, mode)).toEqual(once)
      }),
    )
  })
})

describe('distribute', () => {
  it('equalises gaps and keeps the outer nodes', () => {
    const out = distribute(nodes, 'x')
    expect(out.get('a')).toEqual({ x: 0, y: 5 })
    expect(out.get('c')).toEqual({ x: 100, y: 20 })
    expect(out.get('b')!.x - 10).toBe(100 - (out.get('b')!.x + 20))
  })
  it('leaves fewer than three nodes unchanged', () => {
    expect(distribute(nodes.slice(0, 2), 'y').get('b')).toEqual({ x: 30, y: 0 })
  })
})

describe('snapCentre', () => {
  it('puts the centre on the grid within half a step, idempotently', () => {
    fc.assert(
      fc.property(fc.integer({ min: -1000, max: 1000 }), fc.integer({ min: -1000, max: 1000 }), fc.integer({ min: 1, max: 200 }), fc.integer({ min: 1, max: 200 }), fc.integer({ min: 1, max: 50 }), (x, y, width, height, grid) => {
        const n = box('n', x, y, width, height)
        const p = snapCentre(n, grid)
        const cx = p.x + width / 2
        expect(Math.abs(cx % grid)).toBe(0)
        expect(Math.abs(cx - (x + width / 2))).toBeLessThanOrEqual(grid / 2)
        expect(snapCentre({ ...n, ...p }, grid)).toEqual(p)
      }),
    )
  })
})

describe('FrameMembership', () => {
  it('returns nodes whose centre is inside the frame, excluding the frame', () => {
    const frame = box('f', 0, 0, 100, 100)
    const inside = box('in', 40, 40) // centre 45,45
    const straddling = box('edge', 96, 40) // centre 101
    expect(FrameMembership.membersAt(frame, [frame, inside, straddling])).toEqual(['in'])
  })
})

describe('Diagram.moveNodes', () => {
  function setup() {
    let n = 0
    const workspace = Workspace.empty({ next: () => `id${++n}` })
    const diagram = workspace.root
    const p = workspace.createPlacedResource(diagram, { kind: 'component', name: 'c' }, { x: 0, y: 0 })
    const s = diagram.addShape('box', 's', { x: 1, y: 1 })
    return { workspace, diagram, p, s }
  }
  it('moves placements and shapes with one notification', () => {
    const { workspace, diagram, p, s } = setup()
    let calls = 0
    workspace.subscribe(() => calls++)
    diagram.moveNodes(new Map([[p.id, { x: 5, y: 6 }], [s.id, { x: 7, y: 8 }]]))
    expect(p.position).toEqual({ x: 5, y: 6 })
    expect(s.position).toEqual({ x: 7, y: 8 })
    expect(calls).toBe(1)
  })
  it('changes nothing when an id is unknown', () => {
    const { diagram, p } = setup()
    try {
      diagram.moveNodes(new Map([[p.id, { x: 5, y: 6 }], ['nope', { x: 0, y: 0 }]]))
      expect.unreachable()
    } catch (e) {
      expect((e as DomainError).code).toBe('NOT_IN_DIAGRAM')
    }
    expect(p.position).toEqual({ x: 0, y: 0 })
  })
})
