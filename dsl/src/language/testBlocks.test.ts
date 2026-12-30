import { describe, expect, it } from 'vitest'
import { Workspace } from '../domain/Workspace'
import type { ResourceDecl } from './Ast'
import { compileProject, compileSource } from './compileSource'
import { parseSource, stripRanges } from './testing/parseSource'
const messages = (text: string) => compileSource(text).diagnostics.map((d) => d.message)
describe('tests blocks', () => {
  it('parses a block with notes and optional commas', () => {
    const { file, diagnostics } = parseSource('user U tests "a.test.ts" { "one" note "checks one", "two" "three" }')
    expect(diagnostics).toEqual([])
    const attr = (file.items[0] as ResourceDecl).attrs[0]
    expect(stripRanges(attr)).toEqual({
      tag: 'tests',
      file: { value: 'a.test.ts' },
      tests: [
        { title: { value: 'one' }, note: { value: 'checks one' } },
        { title: { value: 'two' }, note: null },
        { title: { value: 'three' }, note: null },
      ],
    })
  })
  it('keeps the tests of each file and the note on the resource', () => {
    const { workspace, diagnostics } = compileSource(`component A {
      in x
      tests "a.test.ts" { "one" note "checks one", "two" }
      tests "b.test.ts" { "three" }
    }
    database D tests "d.test.ts" { "stores" }`)
    expect(diagnostics).toEqual([])
    const a = workspace!.resources.all.find((r) => r.name === 'A')!
    expect(a.tests).toEqual([
      { file: 'a.test.ts', tests: [{ title: 'one', note: 'checks one' }, { title: 'two' }] },
      { file: 'b.test.ts', tests: [{ title: 'three' }] },
    ])
    expect(workspace!.resources.all.find((r) => r.name === 'D')!.tests).toEqual([{ file: 'd.test.ts', tests: [{ title: 'stores' }] }])
  })
  it('adds a top-level block to a resource declared elsewhere, in a project of files', () => {
    const { workspace, diagnostics } = compileProject([
      { name: 'main.flow', text: 'component A tests "a.ts" { "one" }' },
      { name: 'tests.flow', text: 'tests A "b.ts" { "two" }\ntests A "c.ts" { "three" }' },
    ])
    expect(diagnostics).toEqual([])
    expect(workspace!.resources.all[0].tests.map((b) => b.file)).toEqual(['a.ts', 'b.ts', 'c.ts'])
    expect(messages('user U tests "a.ts" { "x" }\ntests U "a.ts" { "y" }')).toEqual(["Tests for 'a.ts' are listed twice; keep one block per file"])
    expect(messages('tests Nope "a.ts" { "x" }')).toEqual(["Unknown resource 'Nope'"])
  })
  it('reports a duplicate title, a repeated file and a block with no braces', () => {
    expect(messages('user U tests "a.ts" { "x", "x" }')).toEqual(["Duplicate test 'x' in a.ts"])
    expect(messages('user U tests "a.ts" { "x" } tests "a.ts" { "y" }')).toEqual(["Tests for 'a.ts' are listed twice; keep one block per file"])
    expect(messages('user U tests "a.ts"').length).toBeGreaterThan(0)
  })
  it('survives a snapshot round trip and leaves a resource without tests out of it', () => {
    const { workspace } = compileSource('user U tests "a.ts" { "x" note "n" }\nuser V')
    const snapshot = workspace!.toSnapshot()
    expect(snapshot.resources.find((r) => r.name === 'V')).not.toHaveProperty('tests')
    const back = Workspace.restore(JSON.parse(JSON.stringify(snapshot)), { next: () => 'id' })
    expect(back.resources.all.find((r) => r.name === 'U')!.tests).toEqual([{ file: 'a.ts', tests: [{ title: 'x', note: 'n' }] }])
  })
  it('loads an older snapshot that has no tests or e2e fields', () => {
    const { workspace } = compileSource('user U\ndiagram Main { use U }')
    const old = JSON.parse(JSON.stringify(workspace!.toSnapshot()))
    const back = Workspace.restore(old, { next: () => 'id' })
    expect(back.resources.all[0].tests).toEqual([])
    expect(back.diagrams.every((d) => d.e2e === undefined)).toBe(true)
  })
})
describe('e2e diagrams', () => {
  const TEXT = `user U
component A { in x out y }
database D
diagram Main { use U }
diagram "Opens" e2e file "e2e/o.spec.ts" {
  U -> A.x "types"
  A.y -> D
  U -> D
}`
  it('parses the name, the marker and the file', () => {
    const { file, diagnostics } = parseSource(TEXT)
    expect(diagnostics).toEqual([])
    const d = file.items[4]
    expect(stripRanges(d)).toMatchObject({ tag: 'diagram', name: { value: 'Opens' }, e2e: { file: { value: 'e2e/o.spec.ts' } } })
  })
  it('keeps the first ordinary diagram as the root, and numbers the links in source order', () => {
    const { workspace, diagnostics } = compileSource(TEXT)
    expect(diagnostics).toEqual([])
    expect(workspace!.diagrams.map((d) => [d.name, d.e2e?.file])).toEqual([['Main', undefined], ['Opens', 'e2e/o.spec.ts']])
    expect(workspace!.root).toBe(workspace!.diagrams[0].diagram)
    expect(workspace!.diagrams[1].diagram.links.map((l) => l.name)).toEqual(['1. types', '2', '3'])
  })
  it('survives a snapshot round trip', () => {
    const back = Workspace.restore(JSON.parse(JSON.stringify(compileSource(TEXT).workspace!.toSnapshot())), { next: () => 'id' })
    expect(back.diagrams[1].e2e).toEqual({ file: 'e2e/o.spec.ts' })
  })
  it('reports a missing file and an unknown resource', () => {
    expect(messages('diagram "X" e2e { }')).toEqual(['An e2e diagram needs the spec file: e2e file "e2e/name.spec.ts"'])
    expect(messages('diagram "X" e2e file "f" { use Nope }')).toEqual(["Unknown resource 'Nope'"])
  })
  it('works with only e2e diagrams', () => {
    const { workspace, diagnostics } = compileSource('user U\ndiagram "X" e2e file "f" { use U }')
    expect(diagnostics).toEqual([])
    expect(workspace!.root).not.toBe(workspace!.diagrams[1].diagram)
    expect(workspace!.diagrams[1].e2e).toEqual({ file: 'f' })
  })
})
