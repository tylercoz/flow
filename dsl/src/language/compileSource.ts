import type { Workspace } from '../domain/Workspace'
import { Binder } from './Binder'
import { Compiler } from './Compiler'
import { DiagnosticSink, START_OF_TEXT, type Diagnostic } from './diagnostics'
import { Lexer } from './Lexer'
import { Parser } from './Parser'
import { ScopedIdGenerator } from './ScopedIdGenerator'
// `workspace` is null whenever a diagnostic is an error.
export type CompileResult = { workspace: Workspace | null; diagnostics: readonly Diagnostic[] }
// The whole pipeline. A stage runs only when the stages before it found no error, because a partly parsed file would
// make the next stage report names that are only missing because their statement was skipped. Never throws.
export function compileSource(text: string): CompileResult {
  const sink = new DiagnosticSink()
  try {
    const file = new Parser(sink).parse(new Lexer(sink).tokenize(text))
    if (sink.hasErrors) return { workspace: null, diagnostics: sink.all() }
    const bound = new Binder(sink).bind(file)
    if (sink.hasErrors) return { workspace: null, diagnostics: sink.all() }
    const workspace = new Compiler(new ScopedIdGenerator(), sink).compile(file, bound)
    return { workspace: sink.hasErrors ? null : workspace, diagnostics: sink.all() }
  } catch (e) {
    sink.error(START_OF_TEXT, `Internal error: ${e instanceof Error ? e.message : String(e)}`)
    return { workspace: null, diagnostics: sink.all() }
  }
}
