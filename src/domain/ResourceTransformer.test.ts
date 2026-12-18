import { describe, expect, it } from 'vitest'
import { DomainError } from './DomainError'
import { History } from './History'
import { KIND_FIELDS, type ResourceKind } from './ResourceKinds'
import { ResourceTransformer } from './ResourceTransformer'
import { Workspace } from './Workspace'

function setup() {
  let n = 0
  const workspace = Workspace.empty({ next: () => `id${++n}` })
  const diagram = workspace.root
  const typeId = workspace.types[0].id
  const place = (kind: ResourceKind, name: string, extra: { typeId?: string } = {}) =>
    workspace.createPlacedResource(diagram, { kind, name, ...extra }, { x: n, y: n })
  return { workspace, diagram, typeId, place }
}
const codeOf = (fn: () => void) => {
  try {
    fn()
  } catch (e) {
    return (e as DomainError).code
  }
  return undefined
}

describe('KIND_FIELDS', () => {
  it('lists the typed kinds with a typeId', () => {
    expect(Object.entries(KIND_FIELDS).filter(([, f]) => f.includes('typeId')).map(([k]) => k).sort()).toEqual(['artifact', 'input-object'])
  })
})

describe('Workspace.transformResource', () => {
  it('keeps name, note, id, placement and carried fields, and drops the others', () => {
    const { workspace, place, typeId } = setup()
    const p = place('artifact', 'Report', { typeId })
    const r = workspace.resources.get(p.resourceId)!
    r.setNote('n')
    r.setFormat('PDF')
    r.setExample('a.pdf')
    workspace.transformResource(r.id, 'configuration')
    const next = workspace.resources.get(r.id)!
    expect(next.kind).toBe('configuration')
    expect([next.name, next.note, next.format, next.typeId, next.example]).toEqual(['Report', 'n', 'PDF', null, null])
    expect(workspace.placementCount(r.id)).toBe(1)
    expect(workspace.root.placement(p.id)?.position).toEqual(p.position)
  })

  it('carries the type between typed kinds and requires one when entering a typed kind', () => {
    const { workspace, place, typeId } = setup()
    const a = workspace.resources.get(place('artifact', 'A', { typeId }).resourceId)!
    workspace.transformResource(a.id, 'input-object')
    expect(workspace.resources.get(a.id)!.typeId).toBe(typeId)
    const d = workspace.resources.get(place('database', 'D').resourceId)!
    expect(codeOf(() => workspace.transformResource(d.id, 'artifact'))).toBe('TYPE_REQUIRED')
    expect(codeOf(() => workspace.transformResource(d.id, 'artifact', { typeId: 'nope' }))).toBe('UNKNOWN_TYPE')
    expect(workspace.resources.get(d.id)!.kind).toBe('database')
    workspace.transformResource(d.id, 'artifact', { typeId })
    expect(workspace.resources.get(d.id)!.typeId).toBe(typeId)
  })

  it('plans exactly the non-empty fields the target does not carry', () => {
    const { workspace, diagram, place } = setup()
    const r = workspace.resources.get(place('repository', 'Repo').resourceId)!
    const kindOf = (id: string) => workspace.resources.get(id)?.kind
    expect(ResourceTransformer.plan(r, 'database', [diagram], kindOf).droppedFields).toEqual([])
    r.setRemote('https://x')
    expect(ResourceTransformer.plan(r, 'database', [diagram], kindOf).droppedFields).toEqual(['remote'])
    expect(ResourceTransformer.plan(r, 'repository', [diagram], kindOf).droppedFields).toEqual([])
  })

  it('keeps valid links and drops links the new kind cannot hold', () => {
    const { workspace, diagram, place } = setup()
    const a = place('database', 'A')
    const b = place('user', 'B')
    const link = diagram.addLink(a.id, b.id, 'right', 'left')
    workspace.transformResource(b.resourceId, 'repository')
    expect(diagram.links).toContain(link)
    const kindOf = (id: string) => workspace.resources.get(id)?.kind
    expect(ResourceTransformer.plan(workspace.resources.get(b.resourceId)!, 'text', [diagram], kindOf).droppedLinks).toBe(1)
    workspace.transformResource(b.resourceId, 'text')
    expect(diagram.links).toEqual([])
  })

  it('refuses a component as source or target without changing anything', () => {
    const { workspace, place } = setup()
    const c = place('component', 'C')
    const d = place('database', 'D')
    const before = workspace.capture()
    expect(codeOf(() => workspace.transformResource(c.resourceId, 'database'))).toBe('NOT_TRANSFORMABLE')
    expect(codeOf(() => workspace.transformResource(d.resourceId, 'component'))).toBe('NOT_TRANSFORMABLE')
    expect(workspace.capture()).toBe(before)
  })

  it('removes the Resource from containers that cannot hold the new kind', () => {
    const { workspace, place, typeId } = setup()
    const art = place('artifact', 'F', { typeId })
    const dir = workspace.resources.get(place('directory', 'Dir').resourceId)!
    workspace.setMembers(dir.id, [art.resourceId])
    workspace.transformResource(art.resourceId, 'database')
    expect(dir.members).toEqual([])
  })

  it('drops a transformed configuration from the components that list it', () => {
    const { workspace, place } = setup()
    const cfg = place('configuration', 'Cfg')
    const comp = workspace.resources.get(place('component', 'C').resourceId)!
    comp.definition!.setConfigurations([cfg.resourceId])
    workspace.transformResource(cfg.resourceId, 'database')
    expect(comp.definition!.configurationIds).toEqual([])
  })

  it('is one undo step', () => {
    const { workspace, diagram, place } = setup()
    const a = place('database', 'A')
    const b = place('user', 'B')
    diagram.addLink(a.id, b.id, 'right', 'left')
    const history = new History(workspace, { reconcile: () => {} })
    history.start()
    workspace.transformResource(b.resourceId, 'text')
    history.undo()
    expect(history.canUndo).toBe(false)
    expect(workspace.resources.get(b.resourceId)!.kind).toBe('user')
    // Undo rebuilds the Diagram objects, so read the links from the Workspace again.
    expect(workspace.root.links).toHaveLength(1)
  })
})
