import { describe, expect, it } from 'vitest'
import { Workspace } from '../domain/Workspace'
import { freeOrigin } from './freeOrigin'
import { PersistenceError } from './PersistenceError'
import { ProjectImporter } from './ProjectImporter'
import { WorkspaceSerializer } from './WorkspaceSerializer'

const counter = (prefix: string) => {
  let n = 0
  return { next: () => `${prefix}${++n}` }
}
const serializer = new WorkspaceSerializer()

function sourceText(): { text: string; aId: string } {
  const ws = Workspace.empty(counter('src-'))
  ws.setProjectName('Source project')
  const a = ws.createPlacedResource(ws.root, { kind: 'component', name: 'A' }, { x: 0, y: 0 })
  ws.createPlacedResource(ws.root, { kind: 'component', name: '' }, { x: 0, y: 200 })
  ws.createPlacedResource(ws.root, { kind: 'configuration', name: 'Cfg' }, { x: 0, y: 400 })
  return { text: JSON.stringify(serializer.serialize(ws)), aId: a.resourceId }
}

const importerOf = (text: string | null) => new ProjectImporter(serializer, { readText: async () => text })

describe('ProjectImporter.read', () => {
  it('lists the components of a valid file, naming unnamed ones', async () => {
    const source = await importerOf(sourceText().text).read()
    expect(source?.projectName).toBe('Source project')
    expect(source?.components.map((c) => c.name)).toEqual(['A', 'Unnamed'])
  })

  it('returns null when the picker is cancelled', async () => {
    expect(await importerOf(null).read()).toBeNull()
  })

  it.each([['not json {'], [JSON.stringify({ schemaVersion: 18, resources: 'nope' })]])('rejects %s without touching the workspace', async (text) => {
    const target = Workspace.empty(counter('dst-'))
    const before = target.capture()
    await expect(importerOf(text).read()).rejects.toBeInstanceOf(PersistenceError)
    expect(target.capture()).toBe(before)
  })
})

describe('ProjectImporter.import', () => {
  it('places imported components below the existing nodes', async () => {
    const { text, aId } = sourceText()
    const importer = importerOf(text)
    const source = (await importer.read())!
    const target = Workspace.empty(counter('dst-'))
    target.createPlacedResource(target.root, { kind: 'component', name: 'Existing' }, { x: 50, y: 300 })
    const origin = freeOrigin(target.root)
    const created = importer.import(source, [aId], target, target.root)
    expect(created.map((r) => r.name)).toEqual(['A'])
    const placed = target.root.placements.find((p) => p.resourceId === created[0].id)!
    expect(placed.position).toEqual(origin)
    expect(origin.y).toBeGreaterThanOrEqual(400)
  })

  it('changes nothing for an unknown id', async () => {
    const importer = importerOf(sourceText().text)
    const source = (await importer.read())!
    const target = Workspace.empty(counter('dst-'))
    const before = target.capture()
    expect(() => importer.import(source, ['missing'], target, target.root)).toThrow()
    expect(target.capture()).toBe(before)
  })
})

describe('freeOrigin', () => {
  it('is the top-left for an empty Level', () => {
    expect(freeOrigin(Workspace.empty(counter('x-')).root)).toEqual({ x: 0, y: 0 })
  })
})
