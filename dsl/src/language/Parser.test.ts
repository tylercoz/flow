import { describe, expect, it } from 'vitest'
import type { ComponentItem, ResourceDecl } from './Ast'
import { parseSource, stripRanges } from './testing/parseSource'
const messages = (text: string) => parseSource(text).diagnostics.map((d) => d.message)
const first = (text: string) => parseSource(text).file.items[0]
function component(text: string): ComponentItem[] {
  const item = first(text) as ResourceDecl
  if (item.body?.kind !== 'component') throw new Error('not a component')
  return item.body.items
}
describe('Parser: declarations', () => {
  it('parses the project header', () => {
    const { file, diagnostics } = parseSource('project "Login" description "Auth flow"')
    expect(diagnostics).toEqual([])
    expect(file.project?.name.value).toBe('Login')
    expect(file.project?.description?.value).toBe('Auth flow')
  })
  it('parses primitive, enum and struct types', () => {
    const { file, diagnostics } = parseSource('type Id\ntype Role enum { admin, member viewer }\ntype Address struct { street: string, zip: Zip? }')
    expect(diagnostics).toEqual([])
    expect(stripRanges(file.items)).toEqual([
      { tag: 'type', name: { value: 'Id' }, shape: { kind: 'primitive' } },
      { tag: 'type', name: { value: 'Role' }, shape: { kind: 'enum', values: [{ value: 'admin' }, { value: 'member' }, { value: 'viewer' }] } },
      {
        tag: 'type',
        name: { value: 'Address' },
        shape: {
          kind: 'struct',
          fields: [
            { name: { value: 'street' }, type: { names: [{ value: 'string' }], nullable: false } },
            { name: { value: 'zip' }, type: { names: [{ value: 'Zip' }], nullable: true } },
          ],
        },
      },
    ])
  })
  it('parses catalog declarations', () => {
    const { file, diagnostics } = parseSource('exception Bad log audit env DB_URL')
    expect(diagnostics).toEqual([])
    expect(file.items.map((i) => (i.tag === 'catalog' ? `${i.kind}:${i.name.value}` : '?'))).toEqual(['exception:Bad', 'log:audit', 'env:DB_URL'])
  })
  it('parses a note on an exception only', () => {
    const { file, diagnostics } = parseSource('exception Bad note "Wrong password" exception Plain log audit')
    expect(diagnostics).toEqual([])
    expect(file.items.map((i) => (i.tag === 'catalog' ? i.note?.value ?? null : '?'))).toEqual(['Wrong password', null, null])
  })
  it('reports an exception note without a string', () => {
    expect(messages('exception Bad note')[0]).toMatch(/the note in quotes/)
  })
  it('parses a resource with a label and attributes in any order', () => {
    const r = first('artifact report "Quarterly" : Pdf format "PDF" example "q1.pdf" note "n" todo "fix" done') as ResourceDecl
    expect(r.id.value).toBe('report')
    expect(r.label?.value).toBe('Quarterly')
    expect(stripRanges(r.attrs)).toEqual([
      { tag: 'type', name: { value: 'Pdf' } },
      { tag: 'text', key: 'format', value: { value: 'PDF' } },
      { tag: 'text', key: 'example', value: { value: 'q1.pdf' } },
      { tag: 'text', key: 'note', value: { value: 'n' } },
      { tag: 'annotation', kind: 'todo', text: { value: 'fix' }, done: true },
    ])
  })
  it('lets a resource be named after a keyword', () => {
    const { file, diagnostics } = parseSource('user log\nuser type')
    expect(diagnostics).toEqual([])
    expect(file.items).toHaveLength(2)
  })
  it('parses directory and library members and the preview flag', () => {
    const { file, diagnostics } = parseSource('directory Src path "helix/" contains a, b\nlibrary L contains Auth\nconfiguration C preview')
    expect(diagnostics).toEqual([])
    const [d, l, c] = file.items as ResourceDecl[]
    expect(stripRanges(d.attrs)).toEqual([
      { tag: 'text', key: 'path', value: { value: 'helix/' } },
      { tag: 'contains', names: [{ value: 'a' }, { value: 'b' }] },
    ])
    expect(l.attrs).toHaveLength(1)
    expect(stripRanges(c.attrs)).toEqual([{ tag: 'preview' }])
  })
})
describe('Parser: components', () => {
  it('parses ports with types, flags and validation', () => {
    const items = component('component A { in x : string | number? optional multiple validate "non-empty"\n out y }')
    expect(stripRanges(items)).toEqual([
      {
        tag: 'port',
        direction: 'in',
        name: { value: 'x' },
        type: { names: [{ value: 'string' }, { value: 'number' }], nullable: true },
        optional: true,
        multiple: true,
        validate: { value: 'non-empty' },
      },
      { tag: 'port', direction: 'out', name: { value: 'y' }, type: null, optional: false, multiple: false, validate: null },
    ])
  })
  it('parses listings, variables, attributes and the inside block', () => {
    const items = component('component A { throws E1, E2 logs L env V config C var n : number format "int" var m assumption "a" inside { use B } }')
    expect(items.map((i) => i.tag)).toEqual(['listing', 'listing', 'listing', 'listing', 'var', 'var', 'annotation', 'inside'])
    expect(stripRanges(items[4])).toMatchObject({ tag: 'var', name: { value: 'n' }, format: { value: 'int' } })
  })
  it('parses configuration entries with every attribute', () => {
    const r = first('configuration C format "ini" { entry "db.host" : string = "x" section "db" options ["a", "b"] note "n" defines DB entry plain }') as ResourceDecl
    expect(r.body?.kind).toBe('configuration')
    if (r.body?.kind !== 'configuration') return
    expect(stripRanges(r.body.entries)).toEqual([
      {
        tag: 'entry',
        key: { value: 'db.host' },
        type: { names: [{ value: 'string' }], nullable: false },
        default: { value: 'x' },
        options: [{ value: 'a' }, { value: 'b' }],
        section: { value: 'db' },
        note: { value: 'n' },
        defines: { value: 'DB' },
      },
      { tag: 'entry', key: { value: 'plain' }, type: null, default: null, options: null, section: null, note: null, defines: null },
    ])
  })
})
describe('Parser: diagrams', () => {
  it('parses every diagram statement', () => {
    const { file, diagnostics } = parseSource(`diagram Main {
      use Auth as A2
      box b "Check"
      diamond d
      frame f "Group" contains b, d
      on Auth todo "x"
      Auth.token -> Users "stores"
      self.cfg.db.host -> b
    }`)
    expect(diagnostics).toEqual([])
    const body = (file.items[0] as { body: { tag: string }[] }).body
    expect(body.map((s) => s.tag)).toEqual(['use', 'shape', 'shape', 'frame', 'on', 'link', 'link'])
    const link = stripRanges(body[6]) as { source: unknown }
    expect(link.source).toEqual({ self: true, parts: [{ value: 'cfg' }, { value: 'db' }, { value: 'host' }] })
  })
  it('treats a keyword followed by an arrow or dot as a reference', () => {
    const { file, diagnostics } = parseSource('diagram M { use -> box  box.out -> use }')
    expect(diagnostics).toEqual([])
    expect((file.items[0] as { body: unknown[] }).body).toHaveLength(2)
  })
})
describe('Parser: errors and recovery', () => {
  it('reports a missing name with the found token', () => {
    expect(messages('user {')).toEqual(["Expected a name for the user but found '{'"])
  })
  it('reports several errors in one text and still parses the good statements', () => {
    const { file, diagnostics } = parseSource('user {\ndatabase Db\nartifact : T\ncomponent C { in }\nuser Ok')
    expect(diagnostics.length).toBeGreaterThanOrEqual(3)
    const ids = file.items.map((i) => (i.tag === 'resource' ? i.id.value : ''))
    expect(ids).toContain('Db')
    expect(ids).toContain('Ok')
  })
  it('reports a missing closing brace at the opening brace', () => {
    const { diagnostics } = parseSource('component A {\n  in x')
    expect(diagnostics.map((d) => d.message)).toEqual(["Missing '}' for this block"])
    expect(diagnostics[0].range.line).toBe(1)
  })
  it('reports a block on a kind that has none and skips its contents', () => {
    const { diagnostics, file } = parseSource('database Db { in x }\nuser U')
    expect(diagnostics.map((d) => d.message)).toEqual(['A database has no block'])
    expect(file.items).toHaveLength(2)
  })
  it('reports text that starts no declaration', () => {
    expect(messages('hello')).toEqual(['Unexpected \'hello\''])
    expect(messages('}')).toEqual(["Unexpected '}'"])
  })
  it('reports a link with no arrow', () => {
    expect(messages('diagram M { A B }')[0]).toBe("Expected '->' but found 'B'")
  })
  it('always makes progress, also on garbage', () => {
    expect(() => parseSource('{ } [ ] , : | ? = . -> "x" 1 in out }}} {{{ diagram diagram {')).not.toThrow()
  })
})
