import { describe, expect, it } from 'vitest'
import { PersistenceError } from './PersistenceError'
import { WorkspaceSerializer } from './WorkspaceSerializer'

const serializer = new WorkspaceSerializer()
const viewport = { x: 0, y: 0, zoom: 1 }
const raw = (annotations?: unknown) => ({
  schemaVersion: 18,
  project: { name: 'P', description: '', createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z' },
  types: [],
  exceptions: [],
  environmentVariables: [],
  resources: [{ id: 'r1', kind: 'repository', name: 'repo', typeId: null, component: null }],
  diagrams: [{ name: 'D', diagram: { id: 'd', viewport, placements: [{ id: 'p1', resourceId: 'r1', position: { x: 0, y: 0 } }], links: [] } }],
  ...(annotations !== undefined && { annotations }),
})
const ok = { id: 'a1', kind: 'assumption', text: 't', status: 'open', targetId: 'r1', targetKind: 'resource' }

describe('WorkspaceSerializer annotations', () => {
  it('loads an older snapshot without annotations and writes none', () => {
    expect(serializer.deserialize(raw()).annotations).toBeUndefined()
  })
  it('keeps valid annotations on resources and placements', () => {
    const list = [ok, { ...ok, id: 'a2', targetId: 'p1', targetKind: 'placement' }]
    expect(serializer.deserialize(raw(list)).annotations).toEqual(list)
  })
  it.each([
    ['unknown kind', { ...ok, kind: 'rant' }],
    ['unknown status', { ...ok, status: 'wip' }],
    ['unknown target kind', { ...ok, targetKind: 'link' }],
    ['missing target', { ...ok, targetId: 'ghost' }],
    ['target of the wrong kind', { ...ok, targetKind: 'placement' }],
  ])('rejects an annotation with %s', (_, a) => {
    expect(() => serializer.deserialize(raw([a]))).toThrow(PersistenceError)
  })
})
