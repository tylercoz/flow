import { describe, expect, it } from 'vitest'
import { History } from './History'
import { Workspace } from './Workspace'
import type { ResourceDto, WorkspaceSnapshot } from './WorkspaceSnapshot'
const res = (id: string, kind: ResourceDto['kind'], extra: Partial<ResourceDto> = {}): ResourceDto => ({
  id,
  kind,
  name: id,
  typeId: kind === 'artifact' ? 't' : null,
  component: null,
  ...extra,
})
const comp = res('c', 'component', {
  component: { inputs: [], outputs: [], portNodes: [], notes: '', exceptionIds: [], environmentVariableIds: [], localVariables: [], diagram: { id: 'cd', viewport: { x: 0, y: 0, zoom: 1 }, placements: [], links: [] } },
})
const place = (id: string) => ({ id: `p-${id}`, resourceId: id, position: { x: 0, y: 0 } })
function setup() {
  const resources = [res('a', 'artifact'), res('d1', 'directory'), res('d2', 'directory'), res('l', 'library'), comp, res('db', 'database')]
  const snapshot: WorkspaceSnapshot = {
    schemaVersion: 18,
    project: { name: 'P', description: '', createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z' },
    types: [{ id: 't', name: 'T' }] as unknown as WorkspaceSnapshot['types'],
    exceptions: [],
    environmentVariables: [],
    resources,
    diagrams: [{ name: 'D', diagram: { id: 'r', viewport: { x: 0, y: 0, zoom: 1 }, placements: ['a', 'd1', 'd2', 'l', 'c', 'db'].map(place), links: [] } }],
  }
  return Workspace.restore(snapshot, { next: () => crypto.randomUUID() })
}
const members = (w: Workspace, id: string) => w.resources.get(id)!.members
describe('Workspace.setMembers', () => {
  it('keeps order, drops duplicates and notifies once', () => {
    const w = setup()
    const before = w.getVersion()
    w.setMembers('d1', ['d2', 'a', 'd2'])
    expect(members(w, 'd1')).toEqual(['d2', 'a'])
    expect(w.getVersion()).toBe(before + 1)
  })
  it('enforces the per-kind allow-list without mutating', () => {
    const w = setup()
    w.setMembers('d1', ['a'])
    expect(() => w.setMembers('d1', ['a', 'c'])).toThrow(expect.objectContaining({ code: 'INVALID_MEMBER' }))
    expect(() => w.setMembers('l', ['a'])).toThrow(expect.objectContaining({ code: 'INVALID_MEMBER' }))
    expect(() => w.setMembers('d1', ['nope'])).toThrow(expect.objectContaining({ code: 'INVALID_MEMBER' }))
    expect(() => w.setMembers('db', [])).toThrow(expect.objectContaining({ code: 'INVALID_MEMBER' }))
    expect(members(w, 'd1')).toEqual(['a'])
    w.setMembers('l', ['c'])
    expect(members(w, 'l')).toEqual(['c'])
  })
  it('rejects a directory that contains itself, directly or through another directory', () => {
    const w = setup()
    expect(() => w.setMembers('d1', ['d1'])).toThrow(expect.objectContaining({ code: 'MEMBER_CYCLE' }))
    w.setMembers('d1', ['d2'])
    expect(() => w.setMembers('d2', ['d1'])).toThrow(expect.objectContaining({ code: 'MEMBER_CYCLE' }))
    expect(members(w, 'd2')).toEqual([])
  })
  it('removes a deleted member from every container in the same undo step', () => {
    const w = setup()
    w.setMembers('d1', ['a', 'd2'])
    w.setMembers('d2', ['a'])
    w.setMembers('l', ['c'])
    const history = new History(w, { reconcile: () => {} })
    history.start()
    w.removeResource('a')
    expect([members(w, 'd1'), members(w, 'd2')]).toEqual([['d2'], []])
    w.removeResource('c')
    expect(members(w, 'l')).toEqual([])
    history.undo()
    expect(members(w, 'l')).toEqual(['c'])
    history.undo()
    expect([members(w, 'd1'), members(w, 'd2')]).toEqual([['a', 'd2'], ['a']])
    expect(history.canUndo).toBe(false)
  })
})
