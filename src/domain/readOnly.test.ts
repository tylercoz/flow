import { describe, expect, it } from 'vitest'
import { History } from './History'
import { Navigator } from './Navigator'
import { ViewState } from './ViewState'
import { Workspace } from './Workspace'
import { connect } from './testing/connect'
function setup() {
  const workspace = Workspace.empty({ next: () => crypto.randomUUID() })
  const diagram = workspace.root
  const a = workspace.createPlacedResource(diagram, { kind: 'component', name: 'A' }, { x: 0, y: 0 })
  const b = workspace.createPlacedResource(diagram, { kind: 'component', name: 'B' }, { x: 100, y: 0 })
  const link = connect(workspace, diagram, a, b)
  const views = new ViewState(workspace.lock)
  return { workspace, diagram, a, b, link, views }
}
const refused = { code: 'READ_ONLY' }
describe('read-only views', () => {
  it('starts with every option on and the Workspace unlocked', () => {
    const { views, workspace } = setup()
    expect(views.isOn('ports')).toBe(true)
    expect(views.readOnly).toBe(false)
    expect(workspace.lock.locked).toBe(false)
  })
  it('refuses every kind of change in View Mode, and leaves the content as it was', () => {
    const { workspace, diagram, a, b, link, views } = setup()
    const before = workspace.capture()
    views.setOption('ports', false)
    const resource = workspace.resources.get(a.resourceId)!
    const changes = [
      () => a.setPosition({ x: 5, y: 5 }),
      () => a.setBounds({ x: 1, y: 1 }, { width: 9, height: 9 }),
      () => link.setName('x'),
      () => link.setWaypoints([{ x: 1, y: 1 }]),
      () => resource.setName('renamed'),
      () => diagram.setViewport({ x: 1, y: 1, zoom: 2 }),
      () => diagram.addShape('box', 's', { x: 0, y: 0 }),
      () => diagram.addPlacement(b.resourceId, { x: 0, y: 0 }),
      () => diagram.removeLink(link.id),
      () => diagram.removePlacement(a.id),
      () => workspace.setPorts(a.resourceId, 'inputs', [{ name: 'p', typeId: null }]),
      () => workspace.createPlacedResource(diagram, { kind: 'user', name: 'U' }, { x: 0, y: 0 }),
      () => workspace.removeResource(a.resourceId),
      () => workspace.addType('t'),
      () => workspace.addDiagram('d'),
      () => workspace.setProjectName('n'),
      () => workspace.paste(diagram, { placements: [], shapes: [], links: [] }, { x: 0, y: 0 }),
      () => resource.definition?.setNotes('n'),
    ]
    for (const change of changes) expect(change).toThrow(expect.objectContaining(refused))
    expect(workspace.capture()).toBe(before)
  })
  it('allows changes again once every option is back on', () => {
    const { views, a } = setup()
    views.setOption('ports', false)
    views.setOption('ports', true)
    expect(() => a.setPosition({ x: 5, y: 5 })).not.toThrow()
  })
  it('keeps objects rebuilt by an undo under the same lock', () => {
    const { workspace, a, views } = setup()
    const history = new History(workspace, new Navigator(workspace))
    history.start()
    a.setPosition({ x: 7, y: 7 })
    history.undo()
    views.setOption('ports', false)
    expect(() => workspace.root.placements[0].setPosition({ x: 1, y: 1 })).toThrow(expect.objectContaining(refused))
  })
  it('keeps the undo and redo steps when a read-only view refuses them', () => {
    const { workspace, a, views } = setup()
    const history = new History(workspace, new Navigator(workspace))
    history.start()
    a.setPosition({ x: 7, y: 7 })
    views.setOption('ports', false)
    expect(() => history.undo()).toThrow(expect.objectContaining(refused))
    views.setOption('ports', true)
    expect(history.canUndo).toBe(true)
    history.undo()
    expect(workspace.root.placements[0].position).toEqual({ x: 0, y: 0 })
  })
})
