import { describe, expect, it } from 'vitest'
import { History } from '../domain/History'
import { connect } from '../domain/testing/connect'
import { showAllPorts } from '../domain/testing/showPorts'
import { Workspace } from '../domain/Workspace'
import { WorkspaceSerializer } from './WorkspaceSerializer'

const counter = (prefix: string) => {
  let n = 0
  return { next: () => `${prefix}${++n}` }
}
const serializer = new WorkspaceSerializer()

// Source project: component A holds B and C (linked), a configuration with an entry that defines an
// environment variable, and a struct-typed input. A second top-level component, Other, is not part of A.
function source() {
  const ws = Workspace.empty(counter('src-'))
  ws.setProjectName('Source project')
  const number = ws.types.find((t) => t.name === 'number')!
  const point = ws.addType('Point')
  ws.setTypeShape(point.id, { kind: 'struct', values: [], fields: [{ name: 'x', typeId: number.id }] })
  const boom = ws.addException('Boom')
  const home = ws.addEnvironmentVariable('HOME')
  const a = ws.createPlacedResource(ws.root, { kind: 'component', name: 'A' }, { x: 0, y: 0 })
  const def = ws.resources.get(a.resourceId)!.definition!
  const inner = def.diagram
  const b = ws.createPlacedResource(inner, { kind: 'component', name: 'B' }, { x: 0, y: 0 })
  const c = ws.createPlacedResource(inner, { kind: 'component', name: 'C' }, { x: 300, y: 0 })
  connect(ws, inner, b, c)
  const config = ws.createPlacedResource(inner, { kind: 'configuration', name: 'cfg' }, { x: 0, y: 200 })
  ws.setConfigEntries(config.resourceId, [{ key: 'k', typeIds: [number.id], note: '', definesEnvVariableId: home.id }])
  ws.setPorts(a.resourceId, 'inputs', [{ name: 'in', typeIds: [point.id] }])
  def.setExceptions([boom.id])
  def.setConfigurations([config.resourceId])
  def.setEnvironmentVariables([home.id])
  showAllPorts(def)
  const other = ws.createPlacedResource(ws.root, { kind: 'component', name: 'Other' }, { x: 0, y: 300 })
  return { ws, a, other, snap: ws.toSnapshot() }
}
const target = () => {
  const ws = Workspace.empty(counter('dst-'))
  ws.addEnvironmentVariable('home')
  return ws
}
const allIds = (w: Workspace) => [...JSON.stringify(w.toSnapshot()).matchAll(/"id":"([^"]+)"/g)].map((m) => m[1])

describe('Workspace.importComponents', () => {
  it('copies contents under new ids and keeps every reference valid', () => {
    const { snap, a } = source()
    const sourceResources = snap.resources.filter((r) => r.id === a.resourceId || r.name !== 'Other')
    const ws = target()
    const [imported] = ws.importComponents(snap, [a.resourceId], ws.root, { x: 0, y: 0 })
    expect(imported.importedFrom).toBe('Source project')
    expect(ws.resources.all).toHaveLength(sourceResources.length)
    const copy = ws.toSnapshot()
    const nested = copy.resources.filter((r) => r.id !== imported.id && r.kind === 'component')
    expect(nested.every((r) => r.importedFrom === undefined)).toBe(true)
    const links = (d: { links: unknown[] }) => d.links.length
    expect(copy.resources.reduce((n, r) => n + (r.component ? links(r.component.diagram) : 0), 0)).toBe(1)
    const ids = allIds(ws)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.some((id) => id.startsWith('src-'))).toBe(false)
    expect(() => serializer.deserialize(JSON.parse(JSON.stringify(copy)))).not.toThrow()
  })

  it('matches catalog entries by case-insensitive name and adds the rest', () => {
    const { snap, a } = source()
    const ws = target()
    const home = ws.environmentVariables.find((v) => v.name === 'home')!
    const typeCount = ws.types.length
    const [imported] = ws.importComponents(snap, [a.resourceId], ws.root, { x: 0, y: 0 })
    expect(ws.environmentVariables).toHaveLength(1)
    expect(imported.definition!.environmentVariableIds).toEqual([home.id])
    expect(ws.types).toHaveLength(typeCount + 1)
    const point = ws.types.find((t) => t.name === 'Point')!
    expect(point.fields![0].typeId).toBe(ws.types.find((t) => t.name === 'number')!.id)
    expect(imported.definition!.inputs[0].typeIds).toEqual([point.id])
    expect(ws.exceptions.map((e) => e.name)).toEqual(['Boom'])
  })

  it('places each chosen component in a row and imports twice', () => {
    const { snap, a, other } = source()
    const ws = target()
    ws.importComponents(snap, [a.resourceId, other.resourceId], ws.root, { x: 10, y: 50 })
    expect(ws.root.placements.map((p) => p.position)).toEqual([
      { x: 10, y: 50 },
      { x: 210, y: 50 },
    ])
    ws.importComponents(snap, [a.resourceId], ws.root, { x: 0, y: 400 })
    const ids = allIds(ws)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ws.resources.byKind('component').filter((r) => r.importedFrom)).toHaveLength(3)
  })

  it('rejects an unknown or non-component id without changing anything', () => {
    const { snap, a } = source()
    const config = snap.resources.find((r) => r.kind === 'configuration')!
    const ws = target()
    const before = ws.capture()
    expect(() => ws.importComponents(snap, [a.resourceId, 'nope'], ws.root, { x: 0, y: 0 })).toThrow(expect.objectContaining({ code: 'INVALID_RESOURCE' }))
    expect(() => ws.importComponents(snap, [config.id], ws.root, { x: 0, y: 0 })).toThrow(expect.objectContaining({ code: 'INVALID_RESOURCE' }))
    expect(ws.capture()).toBe(before)
  })

  it('is one undo step', () => {
    const { snap, a } = source()
    const ws = target()
    const before = ws.capture()
    const history = new History(ws, { reconcile: () => {} })
    history.start()
    ws.importComponents(snap, [a.resourceId], ws.root, { x: 0, y: 0 })
    history.undo()
    expect(ws.capture()).toBe(before)
    expect(history.canUndo).toBe(false)
  })
})
