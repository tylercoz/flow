// Tests the pure comparison logic of dsl/scripts/verify-rust/ (rustdoc and SCIP against our fact list), not cargo.
import { describe, expect, it } from 'vitest'
import type { FactList, FactNode } from '../../facts/types'
import { classifyOursOnly, classifyRustdocOnly, enclosingMacro, matchItems, visibilityDisagrees, type Item } from '../../../scripts/verify-rust/items'
import { judgeLinks, recallOf, scipCalls } from '../../../scripts/verify-rust/links'
import { formatSummary, pct, type CrateResult } from '../../../scripts/verify-rust/report'
import { flattenRustdoc, type RdDoc } from '../../../scripts/verify-rust/rustdoc'
import { decodeScip, isFnSymbol, lastDescriptor } from '../../../scripts/verify-rust/scip'

const item = (over: Partial<Item>): Item => ({ kind: 'function', key: '', name: 'f', file: 'src/lib.rs', line: 1, endLine: 1, vis: 'pub', ...over })
const source = (text: string) => (file: string) => (file === 'src/lib.rs' ? text.split('\n') : undefined)
const ctx = (text: string, inside = false) => ({ source: source(text), insideFn: () => inside })

describe('matchItems', () => {
  it('pairs by path, then by the last line of a method whose doc comment starts earlier in our lines', () => {
    const rustdoc = [item({ kind: 'struct', key: 'c::S', name: 'S' }), item({ kind: 'method', name: 'new', line: 32, endLine: 38 })]
    const ours = [item({ kind: 'struct', key: 'c::S', name: 'S' }), item({ kind: 'method', name: 'new', line: 21, endLine: 38 }), item({ kind: 'method', name: 'extra', line: 50, endLine: 52 })]
    const m = matchItems(rustdoc, ours)
    expect(m.both).toHaveLength(2)
    expect(m.rOnly).toEqual([])
    expect(m.oOnly.map((i) => i.name)).toEqual(['extra'])
  })
  it('pairs consts by their first line, since a rustdoc const spans its value', () => {
    const m = matchItems([item({ kind: 'const', name: 'STAR', line: 10, endLine: 14 })], [item({ kind: 'const', name: 'STAR', line: 10, endLine: 10 })])
    expect(m.both).toHaveLength(1)
  })
  it('keeps same-path duplicates apart, in order', () => {
    const a = item({ key: 'c::f', line: 1 })
    const b = item({ key: 'c::f', line: 9 })
    expect(matchItems([a, b], [item({ key: 'c::f', line: 1 }), item({ key: 'c::f', line: 9 })]).both).toHaveLength(2)
  })
})

describe('classification', () => {
  it('calls an item inside a macro invocation macro-expanded', () => {
    const text = 'cfg_not_coop! {\n    fn poll_read() {}\n}'
    expect(enclosingMacro('src/lib.rs', 2, source(text))).toBe('cfg_not_coop')
    expect(classifyRustdocOnly(item({ name: 'poll_read', line: 2, endLine: 2 }), ctx(text))).toBe('macro-expanded')
  })
  it('calls a plainly written item we lack a real parser defect', () => {
    expect(classifyRustdocOnly(item({ name: 'plain', line: 1, endLine: 1 }), ctx('fn plain() {}'))).toBe('real parser defect')
  })
  it('knows derives and items in function bodies', () => {
    expect(classifyRustdocOnly(item({ kind: 'impl', derived: true }), ctx('x'))).toBe('macro-expanded')
    expect(classifyRustdocOnly(item({ name: 'inner', line: 1, endLine: 1 }), ctx('fn inner() {}', true))).toBe('inside fn body')
  })
  it('explains our extra items by test, cfg, parent and dyn impl', () => {
    const c = ctx('')
    expect(classifyOursOnly(item({ isTest: true }), [], c)).toBe('test code')
    expect(classifyOursOnly(item({ attrs: ['cfg(feature="x")'] }), [], c)).toBe('cfg/feature')
    expect(classifyOursOnly(item({ attrs: [] }), [item({ attrs: ['cfg(unix)'] })], c)).toBe('cfg/feature')
    expect(classifyOursOnly(item({ kind: 'impl', target: 'dyn Sleep' }), [], c)).toBe('rustdoc omits')
    expect(classifyOursOnly(item({}), [], c, 'macro-expanded')).toBe('macro-expanded')
    expect(classifyOursOnly(item({}), [], c)).toBe('real parser defect')
  })
  it('compares visibility, leaving trait items and the root ambiguity alone', () => {
    const o = (vis: string, over: Partial<Item> = {}) => item({ vis, ...over })
    expect(visibilityDisagrees({ r: o('pub'), o: o('private') })).toBe(true)
    expect(visibilityDisagrees({ r: o('pub'), o: o('pub') })).toBe(false)
    expect(visibilityDisagrees({ r: o('private~crate'), o: o('pub(crate)') })).toBe(false)
    expect(visibilityDisagrees({ r: o('crate~super'), o: o('pub(super)') })).toBe(false)
    expect(visibilityDisagrees({ r: o('default', { trait: true }), o: o('pub', { trait: true }) })).toBe(false)
  })
})

describe('flattenRustdoc', () => {
  const span = (line: number) => ({ filename: 'src\\lib.rs', begin: [line, 1] as [number, number], end: [line + 1, 1] as [number, number] })
  const doc: RdDoc = {
    root: 0, format_version: 62,
    index: {
      0: { id: 0, name: 'c', span: span(1), visibility: 'public', attrs: [], inner: { module: { items: [1, 2, 3] } } },
      1: { id: 1, name: 'm', span: span(3), visibility: { restricted: { parent: 0, path: '::' } }, attrs: [], inner: { module: { items: [] } } },
      2: { id: 2, name: 'S', span: span(10), visibility: 'public', attrs: [], inner: { struct: {} } },
      3: { id: 3, name: 'util', span: span(20), visibility: 'crate', attrs: [], inner: { function: {} } },
      4: { id: 4, name: null, span: span(30), visibility: 'default', attrs: [], inner: { impl: { items: [5], trait: null, for: { resolved_path: { id: 2 } } } } },
      5: { id: 5, name: 'new', span: span(31), visibility: 'public', attrs: [], inner: { function: {} } },
    },
  }
  it('lists modules, items, impls and methods with our vocabulary', () => {
    const items = flattenRustdoc(doc)
    expect(items.map((i) => `${i.kind}:${i.key || i.name}:${i.vis}`)).toEqual([
      'module:c:pub', 'module:c::m:private', 'struct:c::S:pub', 'function:c::util:private~crate', 'impl::default', 'method:new:pub',
    ])
  })
})

/** Protobuf bytes by hand: a varint, a length-delimited field, a string. */
const varint = (n: number): number[] => (n < 128 ? [n] : [(n & 127) | 128, ...varint(n >> 7)])
const field = (no: number, bytes: number[]): number[] => [...varint((no << 3) | 2), ...varint(bytes.length), ...bytes]
const str = (no: number, s: string): number[] => field(no, [...new TextEncoder().encode(s)])
const occurrence = (line0: number, symbol: string, roles = 0, enclosing?: number[]): number[] =>
  field(2, [...field(1, [line0, 0, 1]), ...str(2, symbol), ...(roles ? [...varint((3 << 3) | 0), roles] : []), ...(enclosing ? field(7, enclosing) : [])])

describe('scip', () => {
  const callee = 'rust-analyzer cargo c 0.1 lib/callee().'
  const bytes = new Uint8Array([...field(2, [...str(1, 'src\\lib.rs'), ...occurrence(0, callee, 1), ...occurrence(5, callee)])])
  it('reads documents and occurrences, lines 1-based', () => {
    const docs = decodeScip(bytes)
    expect(docs[0].path).toBe('src/lib.rs')
    expect(docs[0].occurrences.map((o) => [o.line, o.isDefinition])).toEqual([[1, true], [6, false]])
  })
  it('names the last descriptor and spots functions', () => {
    expect(lastDescriptor('rust-analyzer cargo c 0.1 lib/impl#[Flag]new().')).toEqual({ name: 'new', suffix: '().' })
    expect(isFnSymbol('rust-analyzer cargo c 0.1 lib/Error#')).toBe(false)
  })

  const node = (id: string, kind: string, lines: [number, number], extra: Partial<FactNode> = {}): FactNode => ({
    id, kind, name: id.split('::').pop()!, parent: 'c', file: 'src/lib.rs', lines, visibility: 'pub', attrs: [], isTest: false, doc: null, data: {}, ...extra,
  })
  const list: FactList = {
    language: 'rust', root: 'c', problems: [],
    nodes: [node('c::callee', 'function', [1, 3]), node('c::caller', 'function', [5, 9])],
    links: [
      { from: 'c::caller', to: 'c::callee', kind: 'calls', certainty: 'proven', file: 'src/lib.rs', line: 6 },
      { from: 'c::caller', to: 'c::callee', kind: 'calls', certainty: 'approximate', file: 'src/lib.rs', line: 8 },
    ],
  }
  it('judges our links by the references on their line, and counts recall', () => {
    const { calls } = scipCalls(decodeScip(bytes), list)
    expect(calls).toEqual([expect.objectContaining({ caller: 'c::caller', target: 'c::callee', line: 6 })])
    expect(judgeLinks(list, calls).map((v) => v.verdict)).toEqual(['correct', 'unverifiable'])
    const r = recallOf(list, calls)
    expect([r.pairs, r.found, r.foundProven]).toEqual([1, 1, 1])
  })
  it('calls a link wrong when SCIP resolves another target on the line', () => {
    const other = { ...list, links: [{ ...list.links[0], to: 'c::caller' }] }
    const { calls } = scipCalls(decodeScip(bytes), list)
    expect(judgeLinks(other, calls)[0].verdict).toBe('wrong')
  })
})

describe('report', () => {
  it('formats percentages and a summary row', () => {
    expect(pct(1, 4)).toBe('25.0%')
    expect(pct(0, 0)).toBe('n/a')
    const kinds = { both: 3, rustdocOnly: { 'real parser defect': 1 }, oursOnly: {}, visCompared: 3, visDisagree: 0 }
    const r: CrateResult = { crate: 'x', ourNodes: 1, items: { kinds: { module: kinds }, samples: {} }, links: null }
    expect(formatSummary([r])).toContain('| x | 4 | 3 | 1 (1) | 0 (0) | 75.0% | 100.0% |')
  })
})
