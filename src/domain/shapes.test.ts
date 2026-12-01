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
