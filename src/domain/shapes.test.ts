import { describe, expect, it } from 'vitest'
import { Workspace } from './Workspace'
function setup() {
  let n = 0
  const workspace = Workspace.empty({ next: () => `id${++n}` })
  return { workspace, root: workspace.root }
}
describe('Shape', () => {
  it('is added to one Diagram, notifies, and creates no Resource', () => {
    const { workspace, root } = setup()
    const before = workspace.getVersion()
    const shape = root.addShape('diamond', 'valid?', { x: 3, y: 4 })
    expect(root.shapes).toEqual([shape])
    expect(workspace.resources.all).toHaveLength(0)
    expect(workspace.getVersion()).toBeGreaterThan(before)
    expect(workspace.addDiagram('Other').shapes).toHaveLength(0)
  })
  it('links to a Placement and to another Shape, and removal drops those Links', () => {
    const { workspace, root } = setup()
    const box = root.addShape('box', 'a', { x: 0, y: 0 })
    const diamond = root.addShape('diamond', 'b', { x: 100, y: 0 })
    const user = workspace.createPlacedResource(root, { kind: 'user', name: 'u' }, { x: 200, y: 0 })
    root.addLink(box.id, diamond.id, 'right', 'left')
    root.addLink(diamond.id, user.id, 'right', 'left')
    expect(() => root.addLink(box.id, diamond.id, 'nope', 'left')).toThrowError(expect.objectContaining({ code: 'INVALID_PORT' }))
    root.removeShape(diamond.id)
    expect(root.shapes).toEqual([box])
    expect(root.links).toHaveLength(0)
    expect(() => root.removeShape(diamond.id)).toThrowError(expect.objectContaining({ code: 'NOT_IN_DIAGRAM' }))
  })
  describe('frames', () => {
    // Stored size when set, like the view's measured size.
    const sizeIn = (root: ReturnType<typeof setup>['root']) => (id: string) => root.shape(id)?.size ?? { width: 10, height: 10 }
    const frameAt = (root: ReturnType<typeof setup>['root'], x: number, w: number) => {
      const f = root.addShape('frame', 'f', { x, y: 0 })
      f.setBounds({ x, y: 0 }, { width: w, height: w })
      return f
    }
    it('takes members by centre and drops them when moved out, notifying once', () => {
      const { workspace, root } = setup()
      const frame = frameAt(root, 0, 100)
      const inside = root.addShape('box', 'a', { x: 10, y: 10 })
      const outside = root.addShape('box', 'b', { x: 200, y: 0 })
      root.refreshFrames(sizeIn(root))
      expect(frame.members).toEqual([inside.id])
      const v = workspace.getVersion()
      root.refreshFrames(sizeIn(root))
      expect(workspace.getVersion()).toBe(v)
      outside.setPosition({ x: 20, y: 20 })
      root.refreshFrames(sizeIn(root))
      expect(frame.members).toEqual([inside.id, outside.id])
      inside.setPosition({ x: 500, y: 0 })
      root.refreshFrames(sizeIn(root))
      expect(frame.members).toEqual([outside.id])
    })
    it('gives a node to the smallest frame containing it', () => {
      const { root } = setup()
      const big = frameAt(root, 0, 200)
      const small = frameAt(root, 10, 50)
      const node = root.addShape('box', 'a', { x: 20, y: 20 })
      root.refreshFrames(sizeIn(root))
      expect(small.members).toEqual([node.id])
      expect(big.members).toEqual([small.id])
    })
    it('keeps members when the frame is deleted, and forgets a deleted member', () => {
      const { root } = setup()
      const frame = frameAt(root, 0, 100)
      const a = root.addShape('box', 'a', { x: 10, y: 10 })
      const b = root.addShape('box', 'b', { x: 30, y: 30 })
      root.refreshFrames(sizeIn(root))
      root.removeShape(a.id)
      expect(frame.members).toEqual([b.id])
      root.removeShape(frame.id)
      expect(root.shapes).toEqual([b])
    })
    it('remaps members on copy and drops those not copied', () => {
      const { workspace, root } = setup()
      const frame = frameAt(root, 0, 100)
      const a = root.addShape('box', 'a', { x: 10, y: 10 })
      const b = root.addShape('box', 'b', { x: 30, y: 30 })
      root.refreshFrames(sizeIn(root))
      const fragment = workspace.copy(root, new Set([frame.id, a.id]))
      expect(fragment.shapes.find((s) => s.id === frame.id)?.members).toEqual([a.id])
      const pasted = workspace.paste(root, fragment, { x: 300, y: 0 }).shapes
      const copy = pasted.find((s) => s.kind === 'frame')!
      expect(copy.members).toEqual([pasted.find((s) => s.kind === 'box')!.id])
      expect(copy.members).not.toContain(b.id)
    })
    it('rejects members on a box and Links to a frame', () => {
      const { root } = setup()
      const frame = frameAt(root, 0, 100)
      const box = root.addShape('box', 'a', { x: 0, y: 0 })
      expect(() => box.setMembers([frame.id])).toThrowError(expect.objectContaining({ code: 'INVALID_MEMBER' }))
      expect(() => root.addLink(box.id, frame.id, 'right', 'left')).toThrowError(expect.objectContaining({ code: 'INVALID_PORT' }))
    })
  })
  it('is counted as a node when a Diagram is removed', () => {
    const { workspace, root } = setup()
    const other = workspace.addDiagram('Other')
    other.addShape('box', '', { x: 0, y: 0 })
    expect(workspace.diagramImpact(other.id).nodes).toBe(1)
    workspace.removeDiagram(other.id)
    expect(workspace.diagrams).toHaveLength(1)
    expect(root.shapes).toHaveLength(0)
  })
  it('is copied with fresh ids, offset, and the Links between copied nodes', () => {
    const { workspace, root } = setup()
    const a = root.addShape('box', 'a', { x: 10, y: 10 })
    const b = root.addShape('diamond', 'b', { x: 50, y: 10 })
    root.addLink(a.id, b.id, 'right', 'left')
    const pasted = workspace.paste(root, workspace.copy(root, new Set([a.id, b.id])), { x: 5, y: 5 })
    expect(pasted.shapes.map((s) => [s.kind, s.name, s.position])).toEqual([
      ['box', 'a', { x: 15, y: 15 }],
      ['diamond', 'b', { x: 55, y: 15 }],
    ])
    expect(pasted.shapes.map((s) => s.id)).not.toContain(a.id)
    expect(pasted.links).toHaveLength(1)
    expect(root.shapes).toHaveLength(4)
  })
  it('moves into a component Level and leaves its old Level', () => {
    const { workspace, root } = setup()
    const target = workspace.createPlacedResource(root, { kind: 'component', name: '' }, { x: 0, y: 0 })
    const shape = root.addShape('box', 'x', { x: 300, y: 200 })
    const inner = workspace.resources.get(target.resourceId)!.definition!.diagram
    workspace.moveIntoComponent(root, new Set([shape.id]), target.id, { x: 160, y: 0 })
    expect(root.shapes).toHaveLength(0)
    expect(inner.shapes.map((s) => [s.name, s.position])).toEqual([['x', { x: 160, y: 0 }]])
  })
  it('survives a snapshot round trip and undo capture', () => {
    const { workspace, root } = setup()
    const shape = root.addShape('diamond', 'd', { x: 1, y: 2 })
    shape.setBounds({ x: 1, y: 2 }, { width: 150, height: 90 })
    const restored = Workspace.restore(workspace.toSnapshot(), { next: () => crypto.randomUUID() })
    expect(restored.root.shapes.map((s) => [s.id, s.kind, s.name, s.size])).toEqual([[shape.id, 'diamond', 'd', { width: 150, height: 90 }]])
    shape.setName('renamed')
    workspace.replaceContent(restored.capture())
    expect(workspace.root.shapes[0].name).toBe('d')
  })
})
