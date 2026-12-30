import { DiagnosticSink, type SourceRange } from '../language/diagnostics'

// Copy of language/Lexer.ts logic, extended with numbers, parentheses and the hyphenated link kinds.
// `text` of a string token is its decoded value; of any other token, its source text.
export type CodeToken = { kind: 'word' | 'string' | 'number' | 'punct' | 'eof'; text: string; range: SourceRange }

const PUNCT = new Set(['{', '}', '(', ')', ',', ':', '-'])
// The only words that contain a hyphen. Any other `-` is the range dash of `lines 1-9` or starts `->`.
const HYPHENATED = ['returns-error', 'uses-type']
const isWordStart = (c: string): boolean => /[A-Za-z_]/.test(c)
const isWordChar = (c: string): boolean => /[A-Za-z0-9_]/.test(c)
const isDigit = (c: string): boolean => c >= '0' && c <= '9'
const ESCAPES: Record<string, string> = { '"': '"', '\\': '\\', n: '\n' }

type Pos = { line: number; column: number }

// Never throws: a bad character or an unterminated string or comment is reported and lexing goes on.
export class CodeLexer {
  private text = ''
  private i = 0
  private line = 1
  private col = 1

  private readonly sink: DiagnosticSink
  private readonly file: string | undefined

  constructor(sink: DiagnosticSink, file?: string) {
    this.sink = sink
    this.file = file
  }

  tokenize(text: string): CodeToken[] {
    this.text = text
    this.i = 0
    this.line = 1
    this.col = 1
    const tokens: CodeToken[] = []
    for (;;) {
      this.skipTrivia()
      if (this.i >= this.text.length) break
      const token = this.next()
      if (token) tokens.push(token)
    }
    tokens.push({ kind: 'eof', text: '', range: this.rangeFrom(this.here()) })
    return tokens
  }

  private here(): Pos {
    return { line: this.line, column: this.col }
  }

  private rangeFrom(start: Pos): SourceRange {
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

  private next(): CodeToken | null {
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
    if (isDigit(c)) {
      const from = this.i
      while (this.i < this.text.length && isDigit(this.text[this.i])) this.advance()
      return { kind: 'number', text: this.text.slice(from, this.i), range: this.rangeFrom(start) }
    }
    if (isWordStart(c)) {
      const hyphenated = HYPHENATED.find((h) => this.text.startsWith(h, this.i) && !isWordChar(this.text[this.i + h.length] ?? ''))
      const from = this.i
      if (hyphenated) this.advance(hyphenated.length)
      else while (this.i < this.text.length && isWordChar(this.text[this.i])) this.advance()
      return { kind: 'word', text: this.text.slice(from, this.i), range: this.rangeFrom(start) }
    }
    this.advance()
    this.sink.error(this.rangeFrom(start), `Unexpected character '${c}'`)
    return null
  }

  private string(start: Pos): CodeToken {
    return this.text.startsWith('"""', this.i) ? this.tripleQuoted(start) : this.quoted(start)
  }

  private tripleQuoted(start: Pos): CodeToken {
    const end = this.text.indexOf('"""', this.i + 3)
    const raw = this.text.slice(this.i + 3, end < 0 ? undefined : end)
    this.advance((end < 0 ? this.text.length : end + 3) - this.i)
    const range = this.rangeFrom(start)
    if (end < 0) this.sink.error(range, 'Unterminated """ string: add """')
    return { kind: 'string', text: raw.replace(/^\r?\n/, '').replace(/\r?\n[ \t]*$/, ''), range }
  }

  private quoted(start: Pos): CodeToken {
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
