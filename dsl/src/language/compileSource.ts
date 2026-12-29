import type { Workspace } from '../domain/Workspace'
import type { File } from './Ast'
import { Binder } from './Binder'
import { Compiler } from './Compiler'
import { DiagnosticSink, START_OF_TEXT, type Diagnostic } from './diagnostics'
import { Lexer } from './Lexer'
import { Parser } from './Parser'
import { ScopedIdGenerator } from './ScopedIdGenerator'
// `workspace` is null whenever a diagnostic is an error.
export type CompileResult = { workspace: Workspace | null; diagnostics: readonly Diagnostic[] }
// One file of a project. Names are unique within a project.
export type SourceFile = { name: string; text: string }
// One text on its own, as the guide and the tests write it. Its diagnostics name no file.
export function compileSource(text: string): CompileResult {
  return compile([{ file: undefined, text }])
}
// The files of a project share one namespace: whatever one file declares, any other may use, in any order. They are
// read in the given order, which the layout uses to break ties, so the same files always draw the same chart.
export function compileProject(files: readonly SourceFile[]): CompileResult {
  return compile(files.map((f) => ({ file: f.name, text: f.text })))
}
// The whole pipeline. A stage runs only when the stages before it found no error, because a partly parsed file would
// make the next stage report names that are only missing because their statement was skipped. Never throws.
function compile(sources: readonly { file: string | undefined; text: string }[]): CompileResult {
  const sink = new DiagnosticSink()
  try {
    const files = sources.map((s) => new Parser(sink).parse(new Lexer(sink, s.file).tokenize(s.text)))
    if (sink.hasErrors) return { workspace: null, diagnostics: sink.all() }
    const file = merge(files, sink)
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
// The project is one text split up, so its items are joined in order; only the project line may not appear twice.
function merge(files: readonly File[], sink: DiagnosticSink): File {
  const withProject = files.filter((f) => f.project)
  for (const extra of withProject.slice(1)) {
    const first = withProject[0].project!.range.file
    sink.error(extra.project!.range, `The project is already named${first ? ` in ${first}` : ''}; keep one project line`)
  }
  return { project: withProject[0]?.project ?? null, items: files.flatMap((f) => f.items) }
}
