import { describe, expect, it } from 'vitest'
import { Workspace } from '../domain/Workspace'
import { planTransform } from './transformPlan'
function setup() {
  let n = 0
  const workspace = Workspace.empty({ next: () => `id${++n}` })
  const place = (kind: 'database' | 'artifact', name: string) => workspace.createPlacedResource(workspace.root, { kind, name }, { x: 0, y: 0 })
  return { workspace, place }
}
describe('planTransform', () => {
  it('asks for a type when a typed kind is the target and the Resource has none', () => {
    const { workspace, place } = setup()
    const p = place('database', 'Db')
    expect(planTransform(workspace, p.resourceId, 'artifact').needsType).toBe(true)
  })
  it('needs no type for an untyped target', () => {
    const { workspace, place } = setup()
    const p = place('database', 'Db')
    expect(planTransform(workspace, p.resourceId, 'repository')).toEqual({ plan: { droppedFields: [], droppedLinks: 0 }, needsType: false })
  })
  it('rejects a component', () => {
    const { workspace } = setup()
    const c = workspace.createPlacedResource(workspace.root, { kind: 'component', name: 'C' }, { x: 0, y: 0 })
    expect(() => planTransform(workspace, c.resourceId, 'database')).toThrow()
  })
})
