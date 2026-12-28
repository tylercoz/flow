import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { Workspace } from '../domain/Workspace'
import { compileSource } from './compileSource'
import { fileArb } from './testing/astArbitrary'
import { printFile } from './testing/AstPrinter'
const PROGRAM = `
user Customer
database Users
component Auth {
  in credentials : string
  out token : string
  throws Bad
  inside { box Check
    self.credentials -> Check
    Check -> self.token
    Check -> self.Bad "no" }
}
diagram Main { Customer -> Auth.credentials "go"
  Auth.token -> Users }
`
// Every id a workspace holds, so one compile can be checked against another.
function allIds(ws: Workspace): Set<string> {
  const ids = new Set<string>()
  ws.resources.all.forEach((r) => {
    ids.add(r.id)
    r.definition?.inputs.forEach((p) => ids.add(p.id))
    r.definition?.portPlacements.forEach((p) => ids.add(p.id))
  })
  ws.allDiagrams().forEach((d) => {
    ids.add(d.id)
    ;[...d.placements, ...d.shapes, ...d.links].forEach((n) => ids.add(n.id))
  })
  ws.types.forEach((t) => ids.add(t.id))
  return ids
}
const snapshot = (ws: Workspace) => JSON.stringify(ws.toSnapshot())
describe('compileSource properties', () => {
  // Feature: flow-dsl, Property 1: Determinism
  // **Validates: Requirements 11.2**
  it('gives equal workspaces and diagnostics for the same text', () => {
    fc.assert(
      fc.property(fileArb, (file) => {
        const text = printFile(file)
        const a = compileSource(text)
        const b = compileSource(text)
        expect(b.diagnostics).toEqual(a.diagnostics)
        if (a.workspace) expect(snapshot(b.workspace!)).toBe(snapshot(a.workspace))
      }),
    )
  })
  // Feature: flow-dsl, Property 2: Id stability
  // **Validates: Requirements 11.3**
  it('keeps every earlier id when more is added at the end', () => {
    const before = allIds(compileSource(PROGRAM).workspace!)
    fc.assert(
      fc.property(fc.array(fc.constantFrom('user Extra1', 'database Extra2', 'component Extra3 { in x }', 'type Extra4', 'exception Extra5', 'diagram Other { use Auth }'), { minLength: 1, maxLength: 4 }), (extra) => {
        const { workspace, diagnostics } = compileSource(`${PROGRAM}\n${[...new Set(extra)].join('\n')}`)
        expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([])
        const after = allIds(workspace!)
        for (const id of before) expect(after.has(id)).toBe(true)
      }),
    )
  })
  // Feature: flow-dsl, Property 3: Total
  // **Validates: Requirements 11.4**
  it('never throws and never fails internally, whatever the text', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 200 }), (text) => {
        expect(compileSource(text).diagnostics.some((d) => d.message.startsWith('Internal error'))).toBe(false)
      }),
    )
    fc.assert(
      fc.property(fileArb, (file) => {
        const { diagnostics } = compileSource(printFile(file))
        expect(diagnostics.filter((d) => d.message.startsWith('Internal error'))).toEqual([])
      }),
      { numRuns: 300 },
    )
  })
  it('reports an error whenever there is no workspace', () => {
    fc.assert(
      fc.property(fileArb, (file) => {
        const { workspace, diagnostics } = compileSource(printFile(file))
        expect(workspace === null).toBe(diagnostics.some((d) => d.severity === 'error'))
      }),
    )
  })
})
describe('compileSource ids', () => {
  it('derives ids from names', () => {
    const ws = compileSource(PROGRAM).workspace!
    expect(ws.resources.all.map((r) => r.id)).toEqual(['res:Customer', 'res:Users', 'res:Auth#2'])
    expect(ws.root.placements.map((p) => p.id)).toEqual(['place:diagram:Main/Customer', 'place:diagram:Main/Auth', 'place:diagram:Main/Users'])
  })
})
