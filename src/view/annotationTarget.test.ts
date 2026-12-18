import { describe, expect, it } from 'vitest'
import { Workspace } from '../domain/Workspace'
import { annotationTarget } from './annotationTarget'
function setup() {
  let n = 0
  const workspace = Workspace.empty({ next: () => `id${++n}` })
  const a = workspace.createPlacedResource(workspace.root, { kind: 'component', name: 'A' }, { x: 0, y: 0 })
  const aDiagram = workspace.resources.get(a.resourceId)!.definition!.diagram
  const inner = workspace.createPlacedResource(aDiagram, { kind: 'text', name: 'note' }, { x: 5, y: 5 })
  return { workspace, a, inner }
}
describe('annotationTarget', () => {
  it('names a Resource target and locates its first Placement', () => {
    const { workspace, inner } = setup()
    const ann = workspace.addAnnotation({ kind: 'todo', text: 't', targetId: inner.resourceId, targetKind: 'resource' })
    expect(annotationTarget(workspace, ann)).toEqual({ label: 'note', location: { rootId: workspace.root.id, path: [expect.any(String)], placementId: inner.id } })
  })
  it('names a Placement target by its Resource and locates that Placement', () => {
    const { workspace, a } = setup()
    const ann = workspace.addAnnotation({ kind: 'issue', text: 't', targetId: a.id, targetKind: 'placement' })
    expect(annotationTarget(workspace, ann)).toEqual({ label: 'A', location: { rootId: workspace.root.id, path: [], placementId: a.id } })
  })
  it('reports a missing target as deleted and not locatable', () => {
    const { workspace } = setup()
    const ann = { id: 'x', kind: 'todo', text: '', status: 'open', targetId: 'gone', targetKind: 'placement' } as const
    expect(annotationTarget(workspace, ann)).toEqual({ label: 'Deleted', location: null })
  })
})
