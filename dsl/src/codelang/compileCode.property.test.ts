import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { compileCode } from './compileCode'

const FACTS = [
  'pub', 'async', 'unsafe', 'test', 'panics', 'file "x.rs"', 'lines 2-5', 'doc "d"', 'attr "a"', 'attr "b"', 'self "&self"',
  '(p : "u8", q : "i8")', '-> "R"',
]
const compile = (text: string) => compileCode([{ name: 'a.flow', text }])
const method = (facts: readonly string[]) => `crate c { impl "S" { method m ${facts.join(' ')} } }`

describe('compileCode properties', () => {
  it('reads facts in any order to the same fact list', () => {
    fc.assert(
      fc.property(fc.shuffledSubarray(FACTS), fc.nat(1000), (facts, seed) => {
        const reordered = [...facts].sort((a, b) => ((a.length * 31 + seed) % 7) - ((b.length * 31 + seed) % 7) || (a < b ? 1 : -1))
        const sortedAttrs = (list: readonly string[]) => list.filter((f) => f.startsWith('attr'))
        // attr order is the one order that is data: keep it, shuffle the rest around it.
        const a = compile(method(facts))
        const b = compile(method([...reordered.filter((f) => !f.startsWith('attr')), ...sortedAttrs(facts)]))
        expect(a.diagnostics).toEqual([])
        expect(b.factList).toEqual(a.factList)
      }),
    )
  })

  it('never throws on any text', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), (text) => {
        expect(() => compile(text)).not.toThrow()
      }),
    )
  })

  it('never throws on shuffled tokens of the grammar', () => {
    const words = ['crate', 'module', 'impl', 'method', 'field', 'link', 'external', 'problem', '{', '}', '(', ')', '->', ':', '-', 'pub', '"s"', 'x', '3', 'at', 'count', 'for', 'variant', 'signature']
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...words), { maxLength: 40 }), (parts) => {
        expect(() => compile(parts.join(' '))).not.toThrow()
      }),
    )
  })
})
