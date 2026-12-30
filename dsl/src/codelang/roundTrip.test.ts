import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { buildId, implName } from '../facts/factIds'
import { rustProfile } from '../facts/rustProfile'
import type { ConstFact, FactLink, FactList, FactNode, Field, NodeData, Problem, SelfForm, Signature, Variant, Visibility } from '../facts/types'
import { printFactList } from '../printer/printFactList'
import { compileCode } from './compileCode'

const compile = (text: string) => compileCode([{ name: 'a.flow', text }])

// Text that covers every form of the grammar: a hand-written file uses all of them.
const SAMPLE = `crate c edition "2021" lang rust file "src/lib.rs" lines 1-90 {
  module g pub file "src/g.rs" lines 1-80 doc "The \\"graph\\"" {
    function nofile file "" lines 1-2 ()
    struct G pub lines 5-9 { field nodes : "Vec<Node>" }
    enum E lines 10-12 { variant A variant B { field x : "u8" field 0 : "i8" } }
    trait Show lines 13-15 { const NAME : "&str" line 14 type Out : "" signature fmt (f : "&mut Formatter") -> "Result" signature name }
    impl "G" for "Show" lines 16-30 { method fmt pub(super) lines 17-18 unsafe self "&self" -> "String" }
    impl "G" lines 31-40 {
      method add pub(crate) lines 33-40 panics self "&mut self" (n : "Node") -> "NodeId" attr "inline"
    }
    const MAX : "u32" line 3
    foreign c_ext (x : "i32") -> "i32"
    static COUNT : "usize"
    type Id : "u64" line 7
    function build pub(in "crate::a") async lines 42-55 (src : "&str") -> "G"
    function t lines 60-70 test ()
    module empty lines 80-80 {}
  }
}
external serde
link "c::g" -> "serde" imports proven at "src/g.rs":1
link "c::g::build" -> "c::g::<G>::add" calls approximate at "src/g.rs":48 count 4
problem "bad token" at "src/g.rs" : 12
problem "no file here"
problem "whole file" at "src/x.rs"
`

describe('print then compile', () => {
  it('gives back the same fact list for a file that uses every form', () => {
    const first = compile(SAMPLE)
    expect(first.diagnostics).toEqual([])
    const second = compile(printFactList(first.factList))
    expect(second.diagnostics).toEqual([])
    expect(second.factList).toEqual(first.factList)
    expect(first.factList.problems).toHaveLength(3)
    expect(first.factList.links[1].count).toBe(4)
  })

  it('keeps a trait impl, variant fields, const forms and trait signatures in the printed text', () => {
    const text = printFactList(compile(SAMPLE).factList)
    for (const part of [
      'for "Show" lines 16-30', 'variant B { field x : "u8" field "0" : "i8" }', 'static COUNT : "usize"', 'const MAX : "u32" line 3',
      'type Id : "u64" line 7', 'signature fmt (f : "&mut Formatter") -> "Result"', 'count 4', 'problem "bad token" at "src/g.rs" : 12',
      'problem "no file here"\n', 'pub(in "path")',
    ]) {
      expect(text).toContain(part)
    }
  })
})

// A property test: small valid lists built from random specs, printed, compiled, compared by deep equality.
// The list is built in the order the printer writes it (siblings by lines, externals last, links sorted), because
// the printer sorts for a stable text and the reader keeps text order.
const POOL = ['a', 'b', 'pub', 'for', 'line', 'x y', 'q"r', '0', 'Foo', 'Σ']
const TARGETS = ['G', 'Vec<T>', '&str', 'Map<K, V>', '[u8]']
const TRAITS = ['Show', 'a::B<T>', 'Iterator']
const FILES = ['src/a.rs', 'src/b/c.rs', 'x.rs']
const VIS: readonly Visibility[] = ['pub', 'pub(crate)', 'pub(super)', 'pub(in path)', 'private']
const SELF: readonly SelfForm[] = ['none', 'self', '&self', '&mut self']

const text = fc.string({ unit: fc.constantFrom(...'ab Z0:-<>{}"\\\n&'), maxLength: 8 })
const word = fc.constantFrom(...POOL)
const field: fc.Arbitrary<Field> = fc.record({ name: word, type: text })
const fields = fc.array(field, { maxLength: 3 })

interface Spec {
  seed: number
  trait: string | null
  vis: Visibility
  attrs: string[]
  doc: string | null
  test: boolean
  panics: boolean
  async: boolean
  unsafe: boolean
  self: SelfForm
  params: Field[]
  returns: string | null
  childFile: string | null
  len: number
  consts: ConstFact[]
  fields: Field[]
  variants: Variant[]
  signatures: Signature[]
  children: Spec[]
}

const spec = fc.memo((depth: number): fc.Arbitrary<Spec> =>
  fc.record({
    seed: fc.nat(100),
    trait: fc.option(fc.constantFrom(...TRAITS), { nil: null }),
    vis: fc.constantFrom(...VIS),
    attrs: fc.array(text, { maxLength: 2 }),
    doc: fc.option(text, { nil: null }),
    test: fc.boolean(),
    panics: fc.boolean(),
    async: fc.boolean(),
    unsafe: fc.boolean(),
    self: fc.constantFrom(...SELF),
    params: fields,
    returns: fc.option(text, { nil: null }),
    childFile: fc.option(fc.constantFrom('', ...FILES), { nil: null }),
    len: fc.nat(5),
    consts: fc.array(fc.record({ name: word, form: fc.constantFrom('const', 'static', 'type'), type: text, line: fc.nat(50) }), { maxLength: 3 }),
    fields,
    variants: fc.array(fc.record({ name: word, fields }), { maxLength: 3 }),
    signatures: fc.array(fc.record({ name: word, params: fields, returns: fc.option(text, { nil: null }) }), { maxLength: 3 }),
    children: depth <= 0 ? fc.constant([]) : fc.array(spec(depth - 1), { maxLength: 3 }),
  }),
)

const flags = (s: Spec, kind: string): Pick<NodeData, 'isAsync' | 'isUnsafe' | 'mayPanic'> => ({
  ...(s.async && (kind === 'function' || kind === 'method') ? { isAsync: true } : {}),
  ...(s.unsafe && (kind === 'function' || kind === 'method') ? { isUnsafe: true } : {}),
  ...(s.panics ? { mayPanic: true } : {}),
})

function dataOf(s: Spec, kind: string, target: string, edition: string | null): NodeData {
  if (kind === 'package') return { language: 'rust', ...(edition === null ? {} : { edition }), ...flags(s, kind) }
  if (kind === 'module') return { consts: s.consts, ...flags(s, kind) }
  if (kind === 'struct') return { fields: s.fields, ...flags(s, kind) }
  if (kind === 'enum') return { variants: s.variants, ...flags(s, kind) }
  if (kind === 'trait') return { signatures: s.signatures, ...flags(s, kind) }
  if (kind === 'impl') return { target, trait: s.trait, ...flags(s, kind) }
  const base = { params: s.params, returns: s.returns, ...flags(s, kind) }
  return kind === 'method' ? { ...base, selfForm: s.self } : base
}

function build(s: Spec, kind: string, name: string, parent: FactNode | null, index: number, edition: string | null, out: FactNode[]): void {
  const target = kind === 'impl' ? name : ''
  const trait = kind === 'impl' ? s.trait : null
  const segment = kind === 'impl' ? implName(target, trait) : name
  const node: FactNode = {
    id: parent ? buildId(parent.id, segment) : segment,
    kind,
    name,
    parent: parent?.id ?? null,
    file: parent ? parent.file : (s.childFile ?? ''),
    lines: [(index + 1) * 10, (index + 1) * 10 + s.len],
    visibility: s.vis,
    attrs: s.attrs,
    isTest: s.test || (parent?.isTest ?? false),
    doc: s.doc,
    data: dataOf(s, kind, target, edition),
  }
  out.push(node)
  const allowed = rustProfile.kinds[kind].contains
  const kids = allowed.length > 0 ? s.children : []
  kids.forEach((c, i) => {
    const childKind = allowed[(c.seed + i) % allowed.length]
    const childName = childKind === 'impl' ? TARGETS[(s.seed + i) % TARGETS.length] : POOL[(s.seed + i) % POOL.length]
    // Siblings share one file so the printer's sort (file first) keeps the list order.
    build(c, childKind, childName, { ...node, file: s.childFile ?? node.file }, i, null, out)
  })
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
const byLink = (a: FactLink, b: FactLink): number =>
  cmp(a.from, b.from) || cmp(a.to, b.to) || cmp(a.kind, b.kind) || cmp(a.file, b.file) || a.line - b.line || cmp(a.certainty, b.certainty)

const linkSpec = fc.record({
  from: fc.nat(1000),
  to: fc.nat(1000),
  kind: fc.constantFrom(...rustProfile.linkKinds),
  certainty: fc.constantFrom('proven', 'approximate'),
  file: fc.constantFrom('', ...FILES),
  line: fc.nat(99),
  count: fc.option(fc.integer({ min: 0, max: 9 }), { nil: undefined }),
})
const problem: fc.Arbitrary<Problem> = fc.record({ file: fc.constantFrom('', ...FILES), line: fc.option(fc.nat(99), { nil: null }), message: text })

const factList = fc
  .record({ root: spec(3), name: word, edition: fc.option(text, { nil: null }), externals: fc.nat(2), links: fc.array(linkSpec, { maxLength: 4 }), problems: fc.array(problem, { maxLength: 3 }) })
  .map((g): FactList => {
    const nodes: FactNode[] = []
    build(g.root, 'package', g.name, null, 0, g.edition, nodes)
    for (let i = 0; i < g.externals; i++) {
      nodes.push({ id: `ext_${i}`, kind: 'external', name: `ext_${i}`, parent: null, file: '', lines: [0, 0], visibility: 'private', attrs: [], isTest: false, doc: null, data: {} })
    }
    const links: FactLink[] = g.links
      .map((l) => ({ from: nodes[l.from % nodes.length].id, to: nodes[l.to % nodes.length].id, kind: l.kind, certainty: l.certainty, file: l.file, line: l.line, ...(l.count === undefined ? {} : { count: l.count }) }))
      .sort(byLink)
    return { language: 'rust', root: nodes[0].id, nodes, links, problems: g.problems }
  })

describe('print then compile properties', () => {
  it('gives back an equal fact list for random small lists', () => {
    fc.assert(
      fc.property(factList, (list) => {
        const printed = printFactList(list)
        const back = compile(printed)
        expect(back.diagnostics, printed).toEqual([])
        expect(back.factList, printed).toEqual(list)
      }),
      { numRuns: 200 },
    )
  })

  it('prints the same text for a list that was read back', () => {
    fc.assert(
      fc.property(factList, (list) => {
        const printed = printFactList(list)
        expect(printFactList(compile(printed).factList)).toBe(printed)
      }),
      { numRuns: 100 },
    )
  })
})
