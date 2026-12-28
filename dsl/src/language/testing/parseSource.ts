import type { File } from '../Ast'
import { DiagnosticSink, type Diagnostic } from '../diagnostics'
import { Lexer } from '../Lexer'
import { Parser } from '../Parser'
// Test helper: the whole front end in one call.
export function parseSource(text: string): { file: File; diagnostics: readonly Diagnostic[] } {
  const sink = new DiagnosticSink()
  const file = new Parser(sink).parse(new Lexer(sink).tokenize(text))
  return { file, diagnostics: sink.all() }
}
// The AST without source ranges, to compare structure only.
export const stripRanges = (node: unknown): unknown => JSON.parse(JSON.stringify(node, (key, value: unknown) => (key === 'range' ? undefined : value)))
