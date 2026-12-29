// 1-based line and column; `endColumn` is exclusive, so a one-character token at column 5 ends at column 6. `file` names
// the project file the range is in; a text compiled on its own has none.
export type SourceRange = { file?: string; line: number; column: number; endLine: number; endColumn: number }
export type Severity = 'error' | 'warning'
export type Diagnostic = { severity: Severity; message: string; range: SourceRange }
// Where a diagnostic with no source position (a layout failure) is shown.
export const START_OF_TEXT: SourceRange = { line: 1, column: 1, endLine: 1, endColumn: 1 }
// The range from the start of `a` to the end of `b`.
export const spanOf = (a: SourceRange, b: SourceRange): SourceRange => ({ ...a, endLine: b.endLine, endColumn: b.endColumn })
// Collects every problem a stage finds, so one mistake does not hide the rest.
export class DiagnosticSink {
  private readonly items: Diagnostic[] = []
  error(range: SourceRange, message: string): void {
    this.items.push({ severity: 'error', message, range })
  }
  warning(range: SourceRange, message: string): void {
    this.items.push({ severity: 'warning', message, range })
  }
  all(): readonly Diagnostic[] {
    return this.items
  }
  get hasErrors(): boolean {
    return this.items.some((d) => d.severity === 'error')
  }
}
