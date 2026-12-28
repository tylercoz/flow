import { describe, expect, it } from 'vitest'
import { SideChannel } from './SideChannel'
import { Workspace } from './Workspace'
describe('SideChannel', () => {
  it('keeps order and drops duplicates', () => {
    const c = new SideChannel('log', ['a', 'b', 'a'])
    c.set(['c', 'b', 'c'])
    expect(c.ids).toEqual(['c', 'b'])
    c.drop('c')
    expect(c.ids).toEqual(['b'])
  })
})
describe('ComponentDefinition side channels', () => {
  const setup = () => {
    let n = 0
    const ws = Workspace.empty({ next: () => `id${++n}` })
    const placed = ws.createPlacedResource(ws.root, { kind: 'component', name: 'C' }, { x: 0, y: 0 })
    return ws.resources.get(placed.resourceId)!.definition!
  }
  it('loads without logs as an empty list', () => {
    expect(setup().logIds).toEqual([])
  })
  it('shows exception and log ports as nodes with their role, and drops the nodes with the id', () => {
    const def = setup()
    def.setExceptions(['ex'])
    def.setLogs(['lg'])
    const [ex, lg] = def.addPortPlacements([{ portId: 'ex', position: { x: 0, y: 0 } }, { portId: 'lg', position: { x: 0, y: 0 } }])
    expect(def.portRole(ex.id)).toBe('exception')
    expect(def.portRole(lg.id)).toBe('log')
    def.dropException('ex')
    def.setLogs([])
    expect(def.portPlacements).toEqual([])
  })
})
