// Feature: feature-batch-1, Property 27: Transform
// Validates: Requirements 43.1, 43.2, 43.3
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { checkLink } from './LinkRules'
import { History } from './History'
import { handleIds, KIND_FIELDS, MEMBER_KINDS, RESOURCE_KINDS, SIDE_PORTS, type FixedHandleKind, type ResourceKind, type TransferableField } from './ResourceKinds'
import { ResourceTransformer } from './ResourceTransformer'
import { Workspace } from './Workspace'

const FIXED: FixedHandleKind[] = ['database', 'repository', 'artifact', 'user', 'input-object', 'text', 'configuration', 'directory', 'library']
const ALL: ResourceKind[] = [...FIXED, 'component']
const FIELDS: TransferableField[] = ['typeId', 'remote', 'format', 'entries', 'showPreview', 'example', 'path', 'members']
const side = fc.constantFrom(...SIDE_PORTS)

const codeOf = (fn: () => void) => {
  try {
    fn()
  } catch (e) {
    return (e as { code?: string }).code
  }
  return undefined
}

describe('Property 27: Transform', () => {
  it('keeps name, note and carried fields, reports exactly the dropped ones, prunes invalid links, and is one undo step', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL.filter((k) => k !== 'component')),
        fc.constantFrom(...ALL),
        fc.boolean(),
        fc.array(fc.record({ out: fc.boolean(), other: fc.nat(1), a: side, b: side }), { maxLength: 5 }),
        fc.string({ minLength: 1 }),
        (sourceKind, targetKind, giveType, linkSpecs, name) => {
          let n = 0
          const workspace = Workspace.empty({ next: () => `id${++n}` })
          const root = workspace.root
          const typeId = workspace.types[0].id
          const at = () => ({ x: n, y: n })
          const place = (kind: ResourceKind, nm: string, extra: { typeId?: string } = {}) =>
            workspace.createPlacedResource(root, { kind, name: nm, ...extra }, at())

          const src = place(sourceKind, name, RESOURCE_KINDS[sourceKind].typed ? { typeId } : {})
          const resource = workspace.resources.get(src.resourceId)!
          resource.setNote('a note')
          if (resource.kind === 'repository') resource.setRemote('https://x')
          if (resource.kind === 'artifact' || resource.kind === 'configuration') resource.setFormat('json')
          if (resource.kind === 'artifact' || resource.kind === 'input-object') resource.setExample('sample')
          if (resource.kind === 'configuration') {
            resource.setShowPreview(true)
            workspace.setConfigEntries(resource.id, [{ key: 'K', typeIds: [], note: '' }])
          }
          if (resource.kind === 'directory') {
            resource.setPath('/p')
            workspace.setMembers(resource.id, [place('artifact', 'm', { typeId }).resourceId])
          }
          if (resource.kind === 'library') workspace.setMembers(resource.id, [place('component', 'c').resourceId])

          const others = [place('database', 'o1'), place('database', 'o2')]
          if (sourceKind !== 'text') {
            for (const l of linkSpecs) {
              const o = others[l.other].id
              if (l.out) root.addLink(src.id, o, l.a, l.b)
              else root.addLink(o, src.id, l.a, l.b)
            }
          }

          const typedTarget = targetKind !== 'component' && RESOURCE_KINDS[targetKind].typed
          const options = typedTarget && giveType ? { typeId } : {}
          const before = workspace.capture()
          const history = new History(workspace, { reconcile: () => {} })
          history.start()
          const linksBefore = workspace.allDiagrams().flatMap((d) => d.links.map((l) => l.id))

          if (targetKind === 'component') {
            expect(codeOf(() => workspace.transformResource(resource.id, targetKind, options))).toBe('NOT_TRANSFORMABLE')
            expect(workspace.capture()).toBe(before)
            return
          }
          if (typedTarget && !giveType && resource.typeId === null) {
            expect(codeOf(() => workspace.transformResource(resource.id, targetKind, options))).toBe('TYPE_REQUIRED')
            expect(workspace.capture()).toBe(before)
            return
          }

          // Expected report: non-empty source fields the target does not carry, plus members the target kind cannot list.
          const carried = KIND_FIELDS[targetKind]
          const nonEmpty = (f: TransferableField) => {
            const v = resource[f]
            return Array.isArray(v) ? v.length > 0 : v !== null && v !== '' && v !== false
          }
          const expected = FIELDS.filter((f) => nonEmpty(f) && !carried.includes(f))
          if (carried.includes('members') && resource.members?.some((m) => !MEMBER_KINDS[targetKind]!.includes(workspace.resources.get(m)!.kind))) {
            expected.push('members')
          }
          const droppedFields = [...expected].sort()

          const plan = ResourceTransformer.plan(resource, targetKind, workspace.allDiagrams(), (id: string) => workspace.resources.get(id)?.kind, options)
          expect([...plan.droppedFields].sort()).toEqual(droppedFields)

          const placementIds = root.placements.map((p) => p.id)
          const note = resource.note
          workspace.transformResource(resource.id, targetKind, options)

          const next = workspace.resources.get(resource.id)!
          expect(next.kind).toBe(targetKind)
          expect([next.name, next.note]).toEqual([name, note])
          expect(root.placements.map((p) => p.id)).toEqual(placementIds)
          // Carried fields stay; the target's own fields not carried from the source are empty.
          if (carried.includes('format') && resource.format !== null) expect(next.format).toBe(resource.format)
          if (carried.includes('remote') && resource.remote !== null) expect(next.remote).toBe(resource.remote)
          if (!carried.includes('typeId') && !typedTarget) expect(next.typeId).toBeNull()

          const byPlacement = new Map(workspace.allDiagrams().flatMap((d) => d.placements.map((p) => [p.id, workspace.resources.get(p.resourceId)!] as const)))
          for (const d of workspace.allDiagrams()) {
            for (const l of d.links) {
              const s = byPlacement.get(l.sourceId)!
              const t = byPlacement.get(l.targetId)!
              expect(checkLink(handleIds(s.kind, s.definition, 'source'), l.sourcePortId, handleIds(t.kind, t.definition, 'target'), l.targetPortId)).toBeNull()
            }
          }
          // Links to other resources survive whenever the new kind still has side handles.
          const linksAfter = workspace.allDiagrams().flatMap((d) => d.links.map((l) => l.id))
          expect(linksAfter).toEqual(targetKind === 'text' ? [] : linksBefore)

          history.undo()
          expect(history.canUndo).toBe(false)
          expect(workspace.capture()).toBe(before)
        },
      ),
      { numRuns: 100 },
    )
  })
})
