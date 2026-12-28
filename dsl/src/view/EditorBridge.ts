import type { SourceRange } from '../language/diagnostics'
// Lets the diagnostics panel move the editor's cursor without knowing about Monaco. The editor attaches itself when it
// has loaded; before that, and after it is closed, there is nothing to move.
export class EditorBridge {
  private handler: ((range: SourceRange) => void) | null = null
  attach(handler: (range: SourceRange) => void): () => void {
    this.handler = handler
    return () => {
      if (this.handler === handler) this.handler = null
    }
  }
  reveal(range: SourceRange): void {
    this.handler?.(range)
  }
}
