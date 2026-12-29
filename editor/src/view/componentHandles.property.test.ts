// Feature: feature-batch-1, Property 13: Component handles
// **Validates: Requirements 25.1, 29.1, 29.2**
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { DomainError } from '../domain/DomainError'
import { handleIds, SIDE_PORTS } from '../domain/ResourceKinds'
import { Workspace } from '../domain/Workspace'
import { isPortless, toEdges } from './DiagramProjector'

const sides: readonly string[] = SIDE_PORTS
const sorted = (a: readonly string[]) => [...a].sort()
const spec = fc.record({
  inputs: fc.nat(3),
  outputs: fc.nat(3),
  exceptions: fc.nat(3),
  logs: fc.nat(3),
})
const linkSpec = fc.record({ s: fc.nat(5), t: fc.nat(5), sp: fc.nat(20), tp: fc.nat(20) })

function build(specs: readonly (typeof spec extends fc.Arbitrary<infer T> ? T : never)[]) {
  const workspace = Workspace.empty({ next: () => crypto.randomUUID() })
  const diagram = workspace.root
  const exceptions = Array.from({ length: 3 }, (_, i) => workspace.addException(`E${i}`))
  const logs = Array.from({ length: 3 }, (_, i) => workspace.addLogChannel(`L${i}`))
  const comps = specs.map((s, i) => {
    const p = workspace.createPlacedResource(diagram, { kind: 'component', name: `C${i}` }, { x: 0, y: 0 })
    const ports = (n: number, tag: string) => Array.from({ length: n }, (_, k) => ({ name: `${tag}${k}`, typeIds: [] }))
    workspace.setPorts(p.resourceId, 'inputs', ports(s.inputs, 'in'))
    workspace.setPorts(p.resourceId, 'outputs', ports(s.outputs, 'out'))
    const def = diagram.resourceOf(p.id)!.definition!
    def.setExceptions(exceptions.slice(0, s.exceptions).map((e) => e.id))
    def.setLogs(logs.slice(0, s.logs).map((l) => l.id))
    return { placement: p, def }
  })
  return { workspace, diagram, comps }
}

describe('Property 13: Component handles', () => {
  it('handleIds holds the side ids plus exactly the ports of the matching role', () => {
    fc.assert(
      fc.property(fc.array(spec, { minLength: 1, maxLength: 4 }), (specs) => {
        const { comps } = build(specs)
        for (const { def } of comps) {
          const source = [...def.outputs.map((p) => p.id), ...def.exceptionIds, ...def.logIds, ...SIDE_PORTS]
          const target = [...def.inputs.map((p) => p.id), ...SIDE_PORTS]
          expect(sorted(handleIds('component', def, 'source'))).toEqual(sorted(source))
          expect(sorted(handleIds('component', def, 'target'))).toEqual(sorted(target))
        }
      }),
      { numRuns: 100 },
    )
  })

  it('a link is dashed exactly when an end is a side id on a component', () => {
    fc.assert(
      fc.property(fc.array(spec, { minLength: 1, maxLength: 4 }), fc.array(linkSpec, { maxLength: 12 }), (specs, links) => {
        const { workspace, diagram, comps } = build(specs)
        const dbs = [0, 1].map((i) => workspace.createPlacedResource(diagram, { kind: 'database', name: `D${i}` }, { x: 0, y: 0 }))
        const ends = [
          ...comps.map((c) => ({ id: c.placement.id, kind: 'component' as const, def: c.def })),
          ...dbs.map((d) => ({ id: d.id, kind: 'database' as const, def: null })),
        ]
        for (const l of links) {
          const a = ends[l.s % ends.length]
          const b = ends[l.t % ends.length]
          const sh = handleIds(a.kind, a.def, 'source')
          const th = handleIds(b.kind, b.def, 'target')
          try {
            diagram.addLink(a.id, b.id, sh[l.sp % sh.length], th[l.tp % th.length])
          } catch (e) {
            // Self links and rule violations (e.g. duplicates) are not what this property is about.
            if (!(e instanceof DomainError)) throw e
          }
        }
        const edges = toEdges(diagram)
        expect(edges).toHaveLength(diagram.links.length)
        for (const link of diagram.links) {
          const onComponent = (nodeId: string, portId: string) => !!diagram.resourceOf(nodeId)?.definition && sides.includes(portId)
          const expected = onComponent(link.sourceId, link.sourcePortId) || onComponent(link.targetId, link.targetPortId)
          expect(isPortless(diagram, link)).toBe(expected)
          expect(edges.find((e) => e.id === link.id)?.data?.dashed).toBe(expected)
        }
      }),
      { numRuns: 100 },
    )
  })
})
