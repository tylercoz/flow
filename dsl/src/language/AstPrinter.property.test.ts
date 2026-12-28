import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fileArb } from './testing/astArbitrary'
import { printFile } from './testing/AstPrinter'
import { parseSource, stripRanges } from './testing/parseSource'
describe('Parser and AstPrinter', () => {
  // Feature: flow-dsl, Property 4: Print round trip
  // **Validates: Requirements 18.1**
  it('parses printed text back to the same AST with no diagnostics', () => {
    fc.assert(
      fc.property(fileArb, (file) => {
        const { file: parsed, diagnostics } = parseSource(printFile(file))
        expect(diagnostics).toEqual([])
        expect(stripRanges(parsed)).toEqual(stripRanges(file))
      }),
    )
  })
  // Feature: flow-dsl, Property 3: Total (front end)
  // **Validates: Requirements 11.4**
  it('never throws, whatever the text', () => {
    fc.assert(fc.property(fc.string({ maxLength: 200 }), (text) => void parseSource(text)))
  })
  it('never throws on text made of the language own tokens', () => {
    const token = fc.constantFrom('{', '}', '[', ']', ',', ':', '|', '?', '=', '.', '->', '"x"', 'in', 'out', 'user', 'component', 'diagram', 'inside', 'entry', 'self', 'A', 'b', 'frame', 'contains')
    fc.assert(fc.property(fc.array(token, { maxLength: 40 }), (tokens) => void parseSource(tokens.join(' '))))
  })
})
