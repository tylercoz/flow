import { describe, expect, it } from 'vitest'
import { PersistenceError } from './PersistenceError'
import { migrateSnapshot } from './SnapshotMigrator'
import { WorkspaceSerializer } from './WorkspaceSerializer'

const diagram = (id: string, links: unknown[] = []) => ({ id, viewport: { x: 0, y: 0, zoom: 1 }, placements: [], shapes: [], links })
// A snapshot in the v16/v17 shape: one component with an input port and a port node for it.
const old = (schemaVersion: number) => ({
  schemaVersion,
  project: { name: 'P', description: '', createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z' },
  types: [{ id: 't', name: 'T' }],
  exceptions: [],
  environmentVariables: [],
  resources: [
    {
      id: 'c',
      kind: 'component',
      name: 'C',
      typeId: null,
      component: {
        inputs: [{ id: 'in', name: 'in', typeId: 't' }],
        outputs: [],
        portNodes: [{ id: 'in-node', portId: 'in', position: { x: 1, y: 2 } }],
        notes: '',
        exceptionIds: [],
        environmentVariableIds: [],
        localVariables: [],
        diagram: diagram('c-d'),
      },
    },
  ],
  diagrams: [{ name: 'Diagram 1', diagram: diagram('root') }],
})

describe('SnapshotMigrator', () => {
  it('loads a v17 snapshot as schemaVersion 18 and keeps its data', () => {
    const loaded = new WorkspaceSerializer().deserialize(old(17))
    expect(loaded.schemaVersion).toBe(18)
    expect(loaded.resources[0].component!.portNodes).toHaveLength(1)
    expect(loaded.resources[0].component!.inputs[0].typeIds).toEqual(['t'])
  })
  it('turns a v17 entry typeId of null into no types', () => {
    const snapshot = old(17)
    const entry = { id: 'e', key: 'K', typeId: null, note: '' }
    snapshot.resources.push({ id: 'cfg', kind: 'configuration', name: 'Cfg', typeId: null, entries: [entry], component: null } as never)
    const loaded = new WorkspaceSerializer().deserialize(snapshot)
    expect(loaded.resources[1].entries).toEqual([{ id: 'e', key: 'K', typeIds: [], note: '' }])
  })

  it('loads a v16 snapshot as schemaVersion 18 with its unlinked port nodes hidden', () => {
    const loaded = new WorkspaceSerializer().deserialize(old(16))
    expect(loaded.schemaVersion).toBe(18)
    expect(loaded.resources[0].component!.portNodes).toEqual([])
  })

  it('rejects an unsupported version', () => {
    expect(() => migrateSnapshot({ schemaVersion: 15 })).toThrow(PersistenceError)
  })
})
