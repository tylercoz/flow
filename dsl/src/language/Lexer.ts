import { DiagnosticSink, type SourceRange } from './diagnostics'
// `text` of a string token is its decoded value; of a word or punctuation token, its source text.
export type Token = { kind: 'word' | 'string' | 'punct' | 'eof'; text: string; range: SourceRange }
const PUNCT = new Set(['{', '}', '[', ']', ',', ':', '|', '?', '=', '.'])
// The only words that contain a hyphen. Any other `-` must start `->`.
const HYPHENATED = ['input-object', 'edge-case']
const isWordStart = (c: string): boolean => /[A-Za-z_]/.test(c)
const isWordChar = (c: string): boolean => /[A-Za-z0-9_]/.test(c)
const ESCAPES: Record<string, string> = { '"': '"', '\\': '\\', n: '\n' }
// Never throws: a bad character or an unterminated string or comment is reported and lexing goes on.
export class Lexer {
  private readonly sink: DiagnosticSink
  private readonly file: string | undefined
  private text = ''
  private i = 0
  private line = 1
  private col = 1
  // Every range gets `file`, so the stages after the lexer report problems in the right file without knowing of files.
  constructor(sink: DiagnosticSink, file?: string) {
    this.sink = sink
    this.file = file
  }
  tokenize(text: string): Token[] {
    this.text = text
    this.i = 0
    this.line = 1
    this.col = 1
    const tokens: Token[] = []
    for (;;) {
      this.skipTrivia()
      if (this.i >= this.text.length) break
      const token = this.next()
      if (token) tokens.push(token)
    }
    tokens.push({ kind: 'eof', text: '', range: this.rangeFrom(this.here()) })
    return tokens
  }
  private here(): { line: number; column: number } {
    return { line: this.line, column: this.col }
  }
  private rangeFrom(start: { line: number; column: number }): SourceRange {
    const range: SourceRange = { line: start.line, column: start.column, endLine: this.line, endColumn: this.col }
    if (this.file !== undefined) range.file = this.file
    return range
  }
  private advance(count = 1): void {
    for (let k = 0; k < count && this.i < this.text.length; k++) {
      if (this.text[this.i] === '\n') {
        this.line++
        this.col = 1
      } else {
        this.col++
      }
      this.i++
    }
  }
  private skipTrivia(): void {
    for (;;) {
      const c = this.text[this.i]
      if (c === undefined) return
      if (/\s/.test(c)) {
        this.advance()
      } else if (this.text.startsWith('//', this.i)) {
        while (this.i < this.text.length && this.text[this.i] !== '\n') this.advance()
      } else if (this.text.startsWith('/*', this.i)) {
        const start = this.here()
        const end = this.text.indexOf('*/', this.i + 2)
        if (end < 0) {
          this.advance(this.text.length - this.i)
          this.sink.error(this.rangeFrom(start), 'Unterminated comment: add */')
        } else {
          this.advance(end + 2 - this.i)
        }
      } else {
        return
      }
    }
  }
  private next(): Token | null {
    const c = this.text[this.i]
    const start = this.here()
    if (c === '"') return this.string(start)
    if (c === '-' && this.text[this.i + 1] === '>') {
      this.advance(2)
      return { kind: 'punct', text: '->', range: this.rangeFrom(start) }
    }
    if (PUNCT.has(c)) {
      this.advance()
      return { kind: 'punct', text: c, range: this.rangeFrom(start) }
    }
    if (isWordStart(c)) {
      const hyphenated = HYPHENATED.find((h) => this.text.startsWith(h, this.i) && !isWordChar(this.text[this.i + h.length] ?? ''))
      const from = this.i
      if (hyphenated) {
        this.advance(hyphenated.length)
      } else {
        while (this.i < this.text.length && isWordChar(this.text[this.i])) this.advance()
      }
      return { kind: 'word', text: this.text.slice(from, this.i), range: this.rangeFrom(start) }
    }
    this.advance()
    this.sink.error(this.rangeFrom(start), `Unexpected character '${c}'`)
    return null
  }
  private string(start: { line: number; column: number }): Token {
    return this.text.startsWith('"""', this.i) ? this.tripleQuoted(start) : this.quoted(start)
  }
  // A newline right after the opening quotes and the blank, indented last line before the closing quotes are dropped,
  // so a block can be indented like the code around it.
  private tripleQuoted(start: { line: number; column: number }): Token {
    const end = this.text.indexOf('"""', this.i + 3)
    const raw = this.text.slice(this.i + 3, end < 0 ? undefined : end)
    this.advance((end < 0 ? this.text.length : end + 3) - this.i)
    const range = this.rangeFrom(start)
    if (end < 0) this.sink.error(range, 'Unterminated """ string: add """')
    return { kind: 'string', text: raw.replace(/^\r?\n/, '').replace(/\r?\n[ \t]*$/, ''), range }
  }
  private quoted(start: { line: number; column: number }): Token {
    this.advance()
    let value = ''
    for (;;) {
      const c = this.text[this.i]
      if (c === undefined || c === '\n') {
        this.sink.error(this.rangeFrom(start), 'Unterminated string: add a closing " (use """ for text over several lines)')
        break
      }
      this.advance()
      if (c === '"') break
      if (c !== '\\') {
        value += c
        continue
      }
      const escape = this.text[this.i]
      if (escape !== undefined && escape in ESCAPES) {
        value += ESCAPES[escape]
        this.advance()
      } else {
        this.sink.error(this.rangeFrom(start), `Unknown escape '\\${escape ?? ''}'; use \\" \\\\ or \\n`)
        value += '\\'
      }
    }
    return { kind: 'string', text: value, range: this.rangeFrom(start) }
  }
}
