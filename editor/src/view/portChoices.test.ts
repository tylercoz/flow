import { describe, expect, it } from 'vitest'
import { Workspace } from '../domain/Workspace'
import { filterPortChoices, portChoices } from './portChoices'
function setup() {
  const ws = Workspace.empty({ next: () => crypto.randomUUID() })
  const placed = ws.createPlacedResource(ws.root, { kind: 'component', name: 'C' }, { x: 0, y: 0 })
  const def = ws.resources.get(placed.resourceId)!.definition!
  ws.setPorts(placed.resourceId, 'inputs', [{ name: 'request', typeIds: [], optional: true }])
  ws.setPorts(placed.resourceId, 'outputs', [{ name: 'response', typeIds: [] }])
  def.setEnvironmentVariables([ws.addEnvironmentVariable('DATABASE_URL').id])
  def.setLocalVariables([{ name: 'counter' }])
  def.setExceptions([ws.addException('Timeout').id])
  def.setLogs([ws.addLogChannel('audit').id])
  return { ws, def }
}
describe('portChoices', () => {
  it('lists every port with its kind and name, none shown at first', () => {
    const { ws, def } = setup()
    expect(portChoices(def, ws).map((c) => [c.role, c.name, c.shown])).toEqual([
      ['input', 'request?', false],
      ['output', 'response', false],
      ['exception', 'Timeout', false],
      ['log', 'audit', false],
      ['environment', 'DATABASE_URL', false],
      ['local', 'counter', false],
    ])
  })
  it('marks a port shown once it has a node', () => {
    const { ws, def } = setup()
    def.addPortPlacements([{ portId: def.outputs[0].id, position: { x: 0, y: 0 } }])
    expect(portChoices(def, ws).filter((c) => c.shown).map((c) => c.name)).toEqual(['response'])
  })
  it('filters by name or kind, ignoring case', () => {
    const { ws, def } = setup()
    const all = portChoices(def, ws)
    expect(filterPortChoices(all, 'COUNT').map((c) => c.name)).toEqual(['counter'])
    expect(filterPortChoices(all, 'environ').map((c) => c.name)).toEqual(['DATABASE_URL'])
    expect(filterPortChoices(all, '  ')).toHaveLength(6)
    expect(filterPortChoices(all, 'zzz')).toEqual([])
  })
})
