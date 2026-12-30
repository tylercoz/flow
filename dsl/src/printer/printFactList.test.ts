import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { FactLink, FactList, FactNode } from '../facts/types'
import { printFactList } from './printFactList'

const node = (id: string, kind: string, name: string, parent: string | null, first: number, extra: Partial<FactNode> = {}): FactNode => ({
  id, kind, name, parent, file: 'src/lib.rs', lines: [first, first + 3], visibility: 'private', attrs: [], isTest: false, doc: null, data: {}, ...extra,
})
const link = (from: string, to: string, kind: string, line: number, certainty: FactLink['certainty'] = 'proven'): FactLink => ({
  from, to, kind, certainty, file: 'src/lib.rs', line,
})

const sample = (): FactList => ({
  language: 'rust',
  root: 'c',
  nodes: [
    node('c', 'package', 'c', null, 1, { data: { language: 'rust', edition: '2021' }, lines: [1, 90] }),
    node('c::g', 'module', 'g', 'c', 3, { visibility: 'pub', doc: 'The "graph"\nstore' }),
    node('c::g::G', 'struct', 'G', 'c::g', 5, { visibility: 'pub', data: { fields: [{ name: 'nodes', type: 'Vec<Node>' }] } }),
    node('c::g::E', 'enum', 'E', 'c::g', 10, { data: { variants: [{ name: 'A', fields: [] }, { name: 'B', fields: [{ name: 'x', type: 'u8' }] }] } }),
    node('c::g::<G>', 'impl', 'G', 'c::g', 14),
    node('c::g::<G>::add', 'method', 'add', 'c::g::<G>', 15, {
      visibility: 'pub(crate)', attrs: ['inline'],
      data: { selfForm: '&mut self', params: [{ name: 'n', type: 'Node' }], returns: 'NodeId', mayPanic: true },
    }),
    node('c::g::build', 'function', 'build', 'c::g', 20, { visibility: 'pub', data: { isAsync: true, params: [], returns: null } }),
    node('c::g::t', 'function', 't', 'c::g', 30, { isTest: true, data: { params: [] } }),
    node('c::g::empty', 'module', 'empty', 'c::g', 40),
    node('serde', 'external', 'serde', null, 0, { file: '', lines: [0, 0] }),
  ],
  links: [
    link('c::g', 'serde', 'imports', 1),
    link('c::g::build', 'c::g::<G>::add', 'uses type', 22, 'approximate'),
    link('c::g::build', 'c::g::<G>::add', 'calls', 21),
  ],
  problems: [],
})

describe('printFactList', () => {
  it('prints a hand-built list', () => {
    expect(printFactList(sample())).toMatchInlineSnapshot(`
      "crate c edition "2021" lang rust file "src/lib.rs" lines 1-90 {
        module g pub file "src/lib.rs" lines 3-6 doc "The \\"graph\\"\\nstore" {
          struct G pub file "src/lib.rs" lines 5-8 {
            field nodes : "Vec<Node>"
          }
          enum E file "src/lib.rs" lines 10-13 {
            variant A
            variant B { field x : "u8" }
          }
          impl "G" file "src/lib.rs" lines 14-17 {
            method add pub(crate) file "src/lib.rs" lines 15-18 panics self "&mut self" (n : "Node") -> "NodeId" attr "inline"
          }
          function build pub async file "src/lib.rs" lines 20-23 ()
          function t file "src/lib.rs" lines 30-33 test ()
          module empty file "src/lib.rs" lines 40-43 {}
        }
      }
      external serde
      link "c::g" -> "serde" imports proven at "src/lib.rs":1
      link "c::g::build" -> "c::g::<G>::add" calls proven at "src/lib.rs":21
      link "c::g::build" -> "c::g::<G>::add" uses approximate at "src/lib.rs":22
      "
    `)
  })

  it('quotes names that are keywords or not words', () => {
    const list = sample()
    const odd = node('c::pub', 'function', 'pub', 'c', 50, { data: { params: [{ name: '0', type: 'u8' }] } })
    expect(printFactList({ ...list, nodes: [...list.nodes, odd] })).toContain('function "pub" file "src/lib.rs" lines 50-53 ("0" : "u8")')
  })

  it('throws a clear error for an invalid list', () => {
    const list = sample()
    expect(() => printFactList({ ...list, links: [link('c', 'nope', 'calls', 1)] })).toThrow(/link to nope does not exist/)
  })

  it('is deterministic when the input arrays are shuffled', () => {
    const base = sample()
    const expected = printFactList(base)
    fc.assert(
      fc.property(fc.shuffledSubarray([...base.nodes], { minLength: base.nodes.length }), fc.shuffledSubarray([...base.links], { minLength: base.links.length }), (nodes, links) => {
        expect(printFactList({ ...base, nodes, links })).toBe(expected)
      }),
      { numRuns: 100 },
    )
  })
})

// shortcut: no fixture test; dsl/fixtures/rust/basic has no expected.facts.json yet. Add one when the Rust reader lands.
