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
    it('keeps members when the frame is deleted, and forgets a deleted member', () => {
      const { root } = setup()
      const frame = root.addShape('frame', 'f', { x: 0, y: 0 })
      const a = root.addShape('box', 'a', { x: 10, y: 10 })
      const b = root.addShape('box', 'b', { x: 30, y: 30 })
      frame.setMembers([a.id, b.id])
      root.removeShape(a.id)
      expect(frame.members).toEqual([b.id])
      root.removeShape(frame.id)
      expect(root.shapes).toEqual([b])
    })
    it('rejects members on a box and Links to a frame', () => {
      const { root } = setup()
      const frame = root.addShape('frame', 'f', { x: 0, y: 0 })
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
