import { describe, expect, it } from 'vitest'
import { DomainError } from './DomainError'
import { History } from './History'
import { Workspace } from './Workspace'
import type { DiagramDto, ResourceDto, WorkspaceSnapshot } from './WorkspaceSnapshot'

const viewport = { x: 0, y: 0, zoom: 1 }
const diagramDto = (id: string, placements: DiagramDto['placements'] = []): DiagramDto => ({ id, viewport, placements, links: [] })
const componentDto = (id: string, diagram: DiagramDto): ResourceDto => ({
  id,
  kind: 'component',
  name: id,
  typeId: null,
  component: { inputs: [], outputs: [], portNodes: [], notes: '', exceptionIds: [], environmentVariableIds: [], localVariables: [], diagram },
})
// Root places A (pa); A's own Level places B (pb).
const base: WorkspaceSnapshot = {
  schemaVersion: 18,
  project: { name: 'P', description: '', createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z' },
  types: [],
  exceptions: [],
  environmentVariables: [],
  resources: [componentDto('ra', diagramDto('ad', [{ id: 'pb', resourceId: 'rb', position: { x: 0, y: 0 } }])), componentDto('rb', diagramDto('bd'))],
  diagrams: [{ name: 'D', diagram: diagramDto('r', [{ id: 'pa', resourceId: 'ra', position: { x: 0, y: 0 } }]) }],
}
const make = (snapshot: WorkspaceSnapshot = base) => {
  let n = 0
  return Workspace.restore(snapshot, { next: () => `new${++n}` })
}
const note = (targetId: string, targetKind: 'resource' | 'placement') => ({ kind: 'todo' as const, text: 't', targetId, targetKind })

describe('Workspace annotations', () => {
  it('adds, updates, removes and filters', () => {
    const w = make()
    const a = w.addAnnotation(note('ra', 'resource'))
    const b = w.addAnnotation({ ...note('pa', 'placement'), kind: 'issue' })
    expect(a.status).toBe('open')
    w.updateAnnotation(a.id, { status: 'done', text: 'x' })
    expect(w.annotations.find((x) => x.id === a.id)).toMatchObject({ status: 'done', text: 'x' })
    expect(w.filterAnnotations({ status: 'open' }).map((x) => x.id)).toEqual([b.id])
    expect(w.filterAnnotations({ kind: 'todo', status: 'done' }).map((x) => x.id)).toEqual([a.id])
    w.removeAnnotation(a.id)
    expect(w.annotations.map((x) => x.id)).toEqual([b.id])
  })

  it('rejects a target that does not exist, and notifies once per operation', () => {
    const w = make()
    expect(() => w.addAnnotation(note('ghost', 'resource'))).toThrow(DomainError)
    expect(() => w.addAnnotation(note('ra', 'placement'))).toThrow(DomainError)
    const before = w.getVersion()
    w.addAnnotation(note('pb', 'placement'))
    expect(w.getVersion()).toBe(before + 1)
  })

  it('is refused while the workspace is locked', () => {
    const w = make()
    w.lock.setLocked(true)
    expect(() => w.addAnnotation(note('ra', 'resource'))).toThrow(DomainError)
  })

  it('removes a placement annotation with its placement', () => {
    const w = make()
    const keep = w.addAnnotation(note('ra', 'resource'))
    w.addAnnotation(note('pa', 'placement'))
    w.root.removePlacement('pa')
    expect(w.annotations.map((x) => x.id)).toEqual([])
    expect(keep.id).toBeDefined()
  })

  it('deleting a component removes its own, its placements and its nested placements annotations in one undo step', () => {
    const w = make()
    w.addAnnotation(note('ra', 'resource'))
    w.addAnnotation(note('pa', 'placement'))
    w.addAnnotation(note('pb', 'placement'))
    w.addAnnotation(note('rb', 'resource'))
    const history = new History(w, { reconcile: () => {} })
    history.start()
    w.removeResource('ra')
    expect(w.annotations).toEqual([])
    history.undo()
    expect(history.canUndo).toBe(false)
    expect(w.annotations).toHaveLength(4)
  })

  it('removing a diagram removes the annotations of its placements', () => {
    const w = make()
    const second = w.addDiagram('E')
    const p = w.createPlacedResource(second, { kind: 'component', name: 'C' }, { x: 0, y: 0 })
    w.addAnnotation(note(p.id, 'placement'))
    w.removeDiagram(second.id)
    expect(w.annotations).toEqual([])
  })

  it('round-trips through a snapshot and writes none when empty', () => {
    const w = make()
    expect(w.toSnapshot().annotations).toBeUndefined()
    const a = w.addAnnotation(note('ra', 'resource'))
    const copy = make(w.toSnapshot())
    expect(copy.annotations).toEqual([a])
  })

  it('loads a snapshot saved before annotations existed, as empty', () => {
    expect(make(base).annotations).toEqual([])
    const w = make()
    w.addAnnotation(note('ra', 'resource'))
    w.load(base)
    expect(w.annotations).toEqual([])
  })
})
