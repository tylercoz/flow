import type { Diagnostic } from '../language/diagnostics'
// Monaco's MarkerSeverity values, kept here so this stays free of the editor and testable on its own.
export const MARKER_ERROR = 8
export const MARKER_WARNING = 4
export type Marker = { severity: number; message: string; startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }
export function toMarkers(diagnostics: readonly Diagnostic[]): Marker[] {
  return diagnostics.map((d) => {
    const { line, column, endLine, endColumn } = d.range
    // A diagnostic at the end of the text has no width; Monaco draws nothing for an empty range.
    const empty = endLine === line && endColumn <= column
    return {
      severity: d.severity === 'error' ? MARKER_ERROR : MARKER_WARNING,
      message: d.message,
      startLineNumber: line,
      startColumn: column,
      endLineNumber: endLine,
      endColumn: empty ? column + 1 : endColumn,
    }
  })
}
