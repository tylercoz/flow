import { describe, expect, it } from 'vitest'
import { validateFactList } from '../facts/validateFactList'
import { rustProfile } from '../facts/rustProfile'
import { compileCode } from './compileCode'

const EXAMPLE = `crate flow_core edition "2021" lang rust file "src/lib.rs" lines 1-90 {
  module graph pub file "src/graph.rs" lines 1-80 doc "The graph store" {
    struct Graph pub lines 5-9 doc "Nodes and links" {
      field nodes : "Vec<Node>"
    }
    impl "Graph" lines 11-40 {
      method add_node pub lines 13-20 self "&mut self" (n : "Node") -> "NodeId" doc "Adds a node"
      method check lines 22-30 self "&self" -> "Result<(), GraphError>"
    }
    function build pub async lines 42-55 (src : "&str") -> "Graph"
    function t_add lines 60-70 test
  }
}
external serde
link "flow_core::graph::build" -> "flow_core::graph::<Graph>::add_node" calls proven at "src/graph.rs":48
link "flow_core::graph::<Graph>::check" -> "flow_core::graph::<Graph>::add_node" calls approximate at "src/graph.rs":25
link "flow_core::graph" -> "serde" imports proven at "src/graph.rs":1
`

const one = (text: string) => compileCode([{ name: 'a.flow', text }])
const messages = (text: string) => one(text).diagnostics.map((d) => `${d.range.line}: ${d.message}`)
const node = (text: string, id: string) => one(text).factList.nodes.find((n) => n.id === id)

describe('compileCode: the design example', () => {
  const { factList, diagnostics } = one(EXAMPLE)

  it('compiles without a diagnostic into a valid fact list', () => {
    expect(diagnostics).toEqual([])
    expect(validateFactList(factList, rustProfile)).toEqual([])
    expect(factList.root).toBe('flow_core')
    expect(factList.nodes.map((n) => n.id)).toEqual([
      'flow_core', 'flow_core::graph', 'flow_core::graph::Graph', 'flow_core::graph::<Graph>', 'flow_core::graph::<Graph>::add_node',
      'flow_core::graph::<Graph>::check', 'flow_core::graph::build', 'flow_core::graph::t_add', 'serde',
    ])
  })

  it('reads the facts of a method', () => {
    expect(factList.nodes.find((n) => n.name === 'add_node')).toEqual({
      id: 'flow_core::graph::<Graph>::add_node', kind: 'method', name: 'add_node', parent: 'flow_core::graph::<Graph>',
      file: 'src/graph.rs', lines: [13, 20], visibility: 'pub', attrs: [], isTest: false, doc: 'Adds a node',
      data: { params: [{ name: 'n', type: 'Node' }], returns: 'NodeId', selfForm: '&mut self' },
    })
  })

  it('reads links with certainty and place', () => {
    expect(factList.links[1]).toEqual({ from: 'flow_core::graph::<Graph>::check', to: 'flow_core::graph::<Graph>::add_node', kind: 'calls', certainty: 'approximate', file: 'src/graph.rs', line: 25 })
  })
})

describe('compileCode: syntax rules', () => {
  it('reads the root facts', () => {
    expect(node('crate c edition "2021" lang rust', 'c')?.data).toEqual({ language: 'rust', edition: '2021' })
  })

  it('accepts facts in any order and takes the parent file', () => {
    const n = node('crate c file "a.rs" { function f doc "d" test pub async lines 3-4 (x : "u8") -> "u8" }', 'c::f')
    expect(n).toMatchObject({ file: 'a.rs', lines: [3, 4], visibility: 'pub', isTest: true, doc: 'd', data: { isAsync: true, returns: 'u8' } })
  })

  it.each([
    ['pub', 'pub'],
    ['pub(crate)', 'pub(crate)'],
    ['pub(super)', 'pub(super)'],
    ['pub(in "a::b")', 'pub(in path)'],
  ])('reads visibility %s', (text, expected) => {
    const r = one(`crate c { function f ${text} }`)
    expect(r.diagnostics).toEqual([])
    expect(r.factList.nodes[1].visibility).toBe(expected)
  })

  it('keeps pub apart from a parameter list', () => {
    const n = node('crate c { function f pub (crate : "u8") }', 'c::f')
    expect(n).toMatchObject({ visibility: 'pub', data: { params: [{ name: 'crate', type: 'u8' }] } })
  })

  it('reads fields, variants and consts', () => {
    const r = one('crate c { struct S { field a : "u8" field "0" : "i32" } enum E { variant A variant B { field x : "u8" } } module m { const K : "u8" static Z : "i8" line 4 type T : "u8" } }')
    expect(r.diagnostics).toEqual([])
    expect(r.factList.nodes.map((n) => n.data)).toEqual([
      { language: 'rust' },
      { fields: [{ name: 'a', type: 'u8' }, { name: '0', type: 'i32' }] },
      { variants: [{ name: 'A', fields: [] }, { name: 'B', fields: [{ name: 'x', type: 'u8' }] }] },
      { consts: [{ name: 'K', form: 'const', type: 'u8', line: 0 }, { name: 'Z', form: 'static', type: 'i8', line: 4 }, { name: 'T', form: 'type', type: 'u8', line: 0 }] },
    ])
  })

  it('reads an impl with a trait and trait signatures', () => {
    const r = one('crate c { trait T { signature go (a : "u8") -> "u8" signature stop } impl "S" for "T" { method go self "&self" } }')
    expect(r.diagnostics).toEqual([])
    const byKind = Object.fromEntries(r.factList.nodes.map((n) => [n.kind, n]))
    expect(byKind.trait.data.signatures).toEqual([{ name: 'go', params: [{ name: 'a', type: 'u8' }], returns: 'u8' }, { name: 'stop', params: [], returns: null }])
    expect(byKind.impl).toMatchObject({ id: 'c::<S as T>', name: 'S', data: { target: 'S', trait: 'T' } })
    expect(byKind.method.id).toBe('c::<S as T>::go')
  })

  it('reads a link count, a link without a place, and problems', () => {
    const r = one('crate c { function f function g }\nlink "c::f" -> "c::g" uses-type proven count 3\nlink "c::f" -> "c::g" returns-error approximate\nproblem "no mod file" at "x.rs":2\nproblem "bad" at "y.rs"\nproblem "plain"')
    expect(r.diagnostics).toEqual([])
    expect(r.factList.links).toEqual([
      { from: 'c::f', to: 'c::g', kind: 'uses type', certainty: 'proven', file: '', line: 0, count: 3 },
      { from: 'c::f', to: 'c::g', kind: 'returns error', certainty: 'approximate', file: '', line: 0 },
    ])
    expect(r.factList.problems).toEqual([{ file: 'x.rs', line: 2, message: 'no mod file' }, { file: 'y.rs', line: null, message: 'bad' }, { file: '', line: null, message: 'plain' }])
  })

  it('numbers duplicate ids #2, #3 in order, and children follow', () => {
    const r = one('crate c { impl "S" { method a } impl "S" { method a } impl "S" }')
    expect(r.factList.nodes.map((n) => n.id)).toEqual(['c', 'c::<S>', 'c::<S>::a', 'c::<S>#2', 'c::<S>#2::a', 'c::<S>#3'])
  })

  it('lets a link name a node written after it, and a test parent make children tests', () => {
    const r = one('link "c::t::f" -> "c::g" calls proven\ncrate c { module t test { function f } function g }')
    expect(r.diagnostics).toEqual([])
    expect(r.factList.links).toHaveLength(1)
    expect(r.factList.nodes.find((n) => n.id === 'c::t::f')?.isTest).toBe(true)
  })

  it('joins several files into one namespace in name order', () => {
    const r = compileCode([
      { name: 'b.flow', text: 'link "c::f" -> "serde" imports proven' },
      { name: 'a.flow', text: 'crate c { function f }\nexternal serde' },
    ])
    expect(r.diagnostics).toEqual([])
    expect(r.factList.links).toHaveLength(1)
  })

  it('reads an empty project as an empty list', () => {
    const r = compileCode([])
    expect(r.diagnostics).toEqual([])
    expect(r.factList).toMatchObject({ root: '', nodes: [], links: [] })
  })
})

describe('compileCode: diagnostics', () => {
  it('reports an illegal child with its line', () => {
    expect(messages('crate c {\n  struct S {\n    function f\n  }\n}')).toEqual(['3: A struct cannot contain a function'])
    expect(messages('crate c { method m }')).toEqual(['1: A crate cannot contain a method'])
  })

  it('reports a member in the wrong kind', () => {
    expect(messages('crate c { function f { field a : "u8" } }')).toEqual(['1: A function cannot contain a field'])
  })

  it('reports a node outside a crate and a second crate', () => {
    expect(messages('module m')).toEqual(['1: A module must sit inside a crate'])
    expect(messages('crate a\ncrate b')[0]).toContain("2: Only one crate is allowed")
  })

  it('reports facts a kind cannot hold', () => {
    expect(messages('crate c { struct S async }')).toEqual(["1: A struct cannot have 'async'"])
    expect(messages('crate c { function f self "&self" }')).toEqual(["1: A function cannot have 'self'"])
    expect(messages('crate c { function f edition "2021" }')).toEqual(["1: 'edition' belongs on the crate"])
  })

  it('reports a bad self form, bad lines and a repeated fact', () => {
    expect(messages('crate c { impl "S" { method m self "this" } }')).toEqual(["1: Unknown self form 'this'; use \"self\", \"&self\" or \"&mut self\""])
    expect(messages('crate c lines 9-2')).toEqual(['1: Lines 9-2 end before they start'])
    const r = one('crate c doc "a" doc "b"')
    expect(r.diagnostics[0]).toMatchObject({ severity: 'warning', message: "'doc' is given twice; the last one counts" })
    expect(r.factList.nodes[0].doc).toBe('b')
  })

  it('reports unknown link ids, kinds and certainty', () => {
    expect(messages('crate c\nlink "c::x" -> "c" calls proven')).toEqual(["2: Unknown id 'c::x'"])
    expect(messages('crate c\nlink "c" -> "c" jumps proven')[0]).toContain("Unknown link kind 'jumps'")
    expect(messages('crate c\nlink "c" -> "c" calls maybe')).toEqual(["2: Expected 'proven' or 'approximate' but found 'maybe'"])
  })

  it('reports an external that clashes with a node', () => {
    expect(messages('crate c\nexternal c')).toEqual(["2: External 'c' has the same id as a node"])
  })

  it('reports lexer and parser problems and keeps going', () => {
    expect(messages('crate c { function f @ function g }')).toEqual(["1: Unexpected character '@'"])
    expect(messages('crate c { function')[0]).toContain('Expected a name')
    expect(messages('crate c {')).toEqual(["1: Missing '}' for the block of c"])
    expect(messages('crate c { function f ( }')[0]).toContain('Expected a name')
    expect(messages('crate c { unknown x }')[0]).toContain("Unexpected 'unknown'")
    expect(messages('crate c { link "c" -> "c" calls proven }')[0]).toContain('allowed only at the top level')
    expect(messages('crate c lines 1-')[0]).toContain('Expected a number')
    expect(messages('crate c doc')[0]).toContain('Expected a "string"')
    expect(messages('crate c doc "open')[0]).toContain('Unterminated string')
    const r = one('crate c { function f @ function g }')
    expect(r.factList.nodes.map((n) => n.id)).toEqual(['c', 'c::f', 'c::g'])
  })

  it('tags diagnostics with the file name', () => {
    const r = compileCode([{ name: 'x/y.flow', text: 'module m' }])
    expect(r.diagnostics[0].range.file).toBe('x/y.flow')
  })

  it('stops at absurd nesting without throwing', () => {
    const r = one('crate c ' + 'module m { '.repeat(500))
    expect(r.diagnostics.some((d) => d.message.includes('Nested deeper'))).toBe(true)
  })
})
