import { describe, expect, it } from 'vitest'
import { DiagnosticSink } from './diagnostics'
import { Lexer } from './Lexer'
function lex(text: string) {
  const sink = new DiagnosticSink()
  const tokens = new Lexer(sink).tokenize(text)
  return { tokens, messages: sink.all().map((d) => d.message), diagnostics: sink.all() }
}
const texts = (text: string) => lex(text).tokens.map((t) => t.text)
describe('Lexer', () => {
  it('splits words and punctuation, ignoring whitespace and newlines', () => {
    expect(texts('A.out ->\n  B : string | number?')).toEqual(['A', '.', 'out', '->', 'B', ':', 'string', '|', 'number', '?', ''])
  })
  it('keeps input-object and edge-case as single words and leaves other hyphens to the arrow', () => {
    expect(texts('input-object edge-case a->b')).toEqual(['input-object', 'edge-case', 'a', '->', 'b', ''])
  })
  it('does not merge a longer word that only starts like a hyphenated one', () => {
    const { tokens, messages } = lex('input-objects')
    expect(tokens[0].text).toBe('input')
    expect(messages).toEqual(["Unexpected character '-'"])
  })
  it('skips line and block comments', () => {
    expect(texts('a // note\n/* b\nc */ d')).toEqual(['a', 'd', ''])
  })
  it('decodes escapes in quoted strings', () => {
    const { tokens, messages } = lex('"a\\"b\\\\c\\nd"')
    expect(tokens[0]).toMatchObject({ kind: 'string', text: 'a"b\\c\nd' })
    expect(messages).toEqual([])
  })
  it('reads a triple-quoted string raw, dropping the first newline and the blank last line', () => {
    const { tokens } = lex('"""\n  one "quoted" \\n\n  two\n  """')
    expect(tokens[0].text).toBe('  one "quoted" \\n\n  two')
  })
  it('reports an unknown escape', () => {
    expect(lex('"a\\q"').messages[0]).toMatch(/Unknown escape/)
  })
  it('reports a string that ends at a newline and keeps lexing the next line', () => {
    const { tokens, messages } = lex('"abc\nnext')
    expect(messages[0]).toMatch(/Unterminated string/)
    expect(tokens.map((t) => t.text)).toEqual(['abc', 'next', ''])
  })
  it('reports an unterminated triple-quoted string and block comment', () => {
    expect(lex('"""abc').messages[0]).toMatch(/Unterminated """/)
    expect(lex('/* abc').messages[0]).toMatch(/Unterminated comment/)
  })
  it('reports an unexpected character and keeps going', () => {
    const { tokens, messages } = lex('a @ b')
    expect(messages).toEqual(["Unexpected character '@'"])
    expect(tokens.map((t) => t.text)).toEqual(['a', 'b', ''])
  })
  it('gives 1-based line and column ranges with an exclusive end', () => {
    const { tokens } = lex('ab\n  cd')
    expect(tokens[0].range).toEqual({ line: 1, column: 1, endLine: 1, endColumn: 3 })
    expect(tokens[1].range).toEqual({ line: 2, column: 3, endLine: 2, endColumn: 5 })
  })
  it('ends every token list with eof, also for empty text', () => {
    expect(lex('').tokens).toHaveLength(1)
    expect(lex('').tokens[0].kind).toBe('eof')
  })
})
