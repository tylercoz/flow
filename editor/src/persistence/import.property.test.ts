import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { IdGenerator } from '../domain/IdGenerator'
import { buildWorkspace, commandsArb } from '../domain/testing/workspaceArbitrary'
import type { ResourceDto, WorkspaceSnapshot } from '../domain/WorkspaceSnapshot'
import { PersistenceError } from './PersistenceError'
import { ProjectImporter } from './ProjectImporter'
import { WorkspaceSerializer } from './WorkspaceSerializer'
// Feature: feature-batch-1, Property 28: Import
const serializer = new WorkspaceSerializer()
const prefixed = (prefix: string): IdGenerator => {
  let n = 0
  return { next: () => `${prefix}${n++}` }
}
const importerOf = (text: string) => new ProjectImporter(serializer, { readText: async () => text })
// Generated sources always hold at least one component, so a non-empty choice exists.
function sourceWorkspace(commands: Parameters<typeof buildWorkspace>[0]) {
  const ws = buildWorkspace(commands, prefixed('src-'))
  ws.createPlacedResource(ws.root, { kind: 'component', name: 'seed' }, { x: 0, y: 0 })
  return ws
}
// Resources reachable from the chosen components: placed ones, configurations and members.
function closure(snapshot: WorkspaceSnapshot, chosen: readonly string[]): ResourceDto[] {
  const byId = new Map(snapshot.resources.map((r) => [r.id, r]))
  const seen = new Map<string, ResourceDto>()
  const pending = [...chosen]
  while (pending.length > 0) {
    const r = byId.get(pending.pop()!)
    if (!r || seen.has(r.id)) continue
    seen.set(r.id, r)
    pending.push(...(r.members ?? []), ...(r.component?.configurationIds ?? []), ...(r.component?.diagram.placements.map((p) => p.resourceId) ?? []))
  }
  return [...seen.values()]
}
const idsIn = (value: unknown): string[] => [...JSON.stringify(value).matchAll(/"id":"([^"]+)"/g)].map((m) => m[1])
const duplicates = (ids: readonly string[]) => ids.filter((id, i) => ids.indexOf(id) !== i)
// Ports and port nodes are named within their component only, so only copied ones are checked globally (by the added-id check).
function idSpaces(s: WorkspaceSnapshot): Record<string, string[]> {
  const components = s.resources.flatMap((r) => (r.component ? [r.component] : []))
  const diagrams = [...s.diagrams.map((d) => d.diagram), ...components.map((c) => c.diagram)]
  return {
    resources: s.resources.map((r) => r.id),
    diagrams: diagrams.map((d) => d.id),
    nodes: diagrams.flatMap((d) => [...d.placements, ...(d.shapes ?? [])].map((n) => n.id)),
    links: diagrams.flatMap((d) => d.links.map((l) => l.id)),
    entries: s.resources.flatMap((r) => (r.entries ?? []).map((e) => e.id)),
    localVariables: components.flatMap((c) => c.localVariables.map((v) => v.id)),
    catalogs: [...s.types, ...s.exceptions, ...(s.logs ?? []), ...s.environmentVariables].map((e) => e.id),
  }
}
describe('Property 28: Import', () => {
  // **Validates: Requirements 44.1**
  it('Feature: feature-batch-1, Property 28: import adds the chosen structure under fresh unique ids and stays loadable', () => {
    fc.assert(
      fc.property(commandsArb, commandsArb, fc.infiniteStream(fc.nat({ max: 1000 })), (sourceCommands, targetCommands, picks) => {
        const source = sourceWorkspace(sourceCommands)
        const snapshot = serializer.deserialize(JSON.parse(JSON.stringify(serializer.serialize(source))))
        // The generator picks port ids itself and can repeat one within a component; the app assigns unique ones.
        fc.pre(snapshot.resources.every((r) => !r.component || duplicates([...r.component.inputs, ...r.component.outputs].map((p) => p.id)).length === 0))
        const components = snapshot.resources.filter((r) => r.kind === 'component')
        const it = picks[Symbol.iterator]()
        const chosen = components.filter(() => it.next().value % 2 === 0).map((r) => r.id)
        if (chosen.length === 0) chosen.push(components[0].id)

        const target = buildWorkspace(targetCommands, prefixed('dst-'))
        const before = target.toSnapshot()
        const beforeIds = new Set(idsIn(before))
        new ProjectImporter(serializer, { readText: async () => null }).import({ snapshot, projectName: '', components: [] }, chosen, target, target.root)
        const after = target.toSnapshot()

        const copied = closure(snapshot, chosen)
        const diagrams = copied.flatMap((r) => (r.component ? [r.component.diagram] : []))
        const count = (f: (d: (typeof diagrams)[number]) => number) => diagrams.reduce((n, d) => n + f(d), 0)
        const total = (s: WorkspaceSnapshot, f: (d: (typeof diagrams)[number]) => number) =>
          s.resources.reduce((n, r) => n + (r.component ? f(r.component.diagram) : 0), 0)
        expect(after.resources.length - before.resources.length).toBe(copied.length)
        // The copied inner Placements are in component Levels; one more per chosen component lands on the target root.
        expect(total(after, (d) => d.placements.length) - total(before, (d) => d.placements.length)).toBe(count((d) => d.placements.length))
        expect(after.diagrams[0].diagram.placements.length - before.diagrams[0].diagram.placements.length).toBe(chosen.length)
        expect(total(after, (d) => d.links.length) - total(before, (d) => d.links.length)).toBe(count((d) => d.links.length))
        expect(total(after, (d) => (d.shapes ?? []).length) - total(before, (d) => (d.shapes ?? []).length)).toBe(count((d) => (d.shapes ?? []).length))

        for (const [space, ids] of Object.entries(idSpaces(after))) expect(duplicates(ids), space).toEqual([])
        const added = idsIn(after).filter((id) => !beforeIds.has(id))
        const sourceIds = new Set(idsIn(snapshot))
        expect(added.filter((id) => sourceIds.has(id))).toEqual([])
        expect(duplicates(added)).toEqual([])

        expect(() => serializer.deserialize(JSON.parse(JSON.stringify(after)))).not.toThrow()
      }),
      { numRuns: 100 },
    )
  })
  // **Validates: Requirements 44.3**
  it('Feature: feature-batch-1, Property 28: a corrupt file is rejected and the workspace capture is unchanged', async () => {
    const valid = JSON.parse(JSON.stringify(serializer.serialize(sourceWorkspace([]))))
    const dangling = JSON.parse(JSON.stringify(valid))
    dangling.resources[0].component.diagram.placements.push({ id: 'p-x', resourceId: 'missing', position: { x: 0, y: 0 } })
    const corrupt = fc.oneof(
      fc.string().filter((s) => { try { JSON.parse(s); return false } catch { return true } }),
      fc.jsonValue().map((v) => JSON.stringify(v)).filter((s) => { try { serializer.deserialize(JSON.parse(s)); return false } catch { return true } }),
      fc.constant(JSON.stringify(dangling)),
    )
    await fc.assert(
      fc.asyncProperty(commandsArb, corrupt, async (commands, text) => {
        const target = buildWorkspace(commands, prefixed('dst-'))
        const before = target.capture()
        await expect(importerOf(text).read()).rejects.toBeInstanceOf(PersistenceError)
        expect(target.capture()).toBe(before)
      }),
      { numRuns: 100 },
    )
  })
})
