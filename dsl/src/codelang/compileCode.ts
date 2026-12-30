import { DiagnosticSink, type Diagnostic } from '../language/diagnostics'
import { rustProfile } from '../facts/rustProfile'
import type { FactList, LanguageProfile } from '../facts/types'
import { CodeBinder } from './CodeBinder'
import { CodeLexer } from './CodeLexer'
import { CodeParser } from './CodeParser'
import type { FileAst } from './CodeAst'

export type CodeFile = { name: string; text: string }
export type CodeResult = { factList: FactList; diagnostics: readonly Diagnostic[] }

const byName = (a: CodeFile, b: CodeFile): number => {
  const x = a.name.replace(/\\/g, '/')
  const y = b.name.replace(/\\/g, '/')
  return x < y ? -1 : x > y ? 1 : 0
}

// Reads a project of code DSL files in one namespace into a FactList. Files are read in name order so `#2` ids stay
// stable. Never throws: problems come back as diagnostics, and what could be read is still in the FactList.
export function compileCode(files: readonly CodeFile[], profile: LanguageProfile = rustProfile): CodeResult {
  const sink = new DiagnosticSink()
  const kindWords = new Set(Object.entries(profile.kinds).filter(([key]) => key !== profile.externalKind).map(([, spec]) => spec.label))
  const parsed: FileAst[] = [...files].sort(byName).map((f) => ({
    file: f.name,
    items: new CodeParser(new CodeLexer(sink, f.name).tokenize(f.text), sink, kindWords).parseFile(),
  }))
  const factList = new CodeBinder(profile, sink).bind(parsed)
  return { factList, diagnostics: sink.all() }
}
