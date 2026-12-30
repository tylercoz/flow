import { DiagnosticSink, type SourceRange } from '../language/diagnostics'
import type { Visibility } from '../facts/types'
import type { ExternalAst, FactAst, LinkAst, MemberAst, NodeAst, Param, ProblemAst, TopAst } from './CodeAst'
import type { CodeToken } from './CodeLexer'

const FLAGS = new Set(['async', 'unsafe', 'test', 'panics'])
const TEXT_FACTS = new Set(['edition', 'lang', 'file', 'doc', 'attr', 'self', 'for'])
const MEMBER_WORDS = new Set(['field', 'variant', 'const', 'static', 'type', 'signature', 'foreign'])
// Deep enough for any real crate; stops a runaway `{{{{` from overflowing the stack.
const MAX_DEPTH = 100

// Reads the grammar in dsl/docs/code-dsl-design.md section 1. Never throws: a problem is reported and
// the parser skips to the next token it understands. `kindWords` are the node kinds of the language profile.
export class CodeParser {
  private pos = 0
  private depth = 0

  private readonly tokens: CodeToken[]
  private readonly sink: DiagnosticSink
  private readonly kindWords: ReadonlySet<string>

  constructor(tokens: CodeToken[], sink: DiagnosticSink, kindWords: ReadonlySet<string>) {
    this.tokens = tokens
    this.sink = sink
    this.kindWords = kindWords
  }

  parseFile(): TopAst[] {
    const items: TopAst[] = []
    while (this.peek().kind !== 'eof') {
      const item = this.topItem()
      if (item) items.push(item)
    }
    return items
  }

  private peek(offset = 0): CodeToken {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)]
  }

  private take(): CodeToken {
    const t = this.peek()
    if (t.kind !== 'eof') this.pos++
    return t
  }

  private isWord(text: string, offset = 0): boolean {
    const t = this.peek(offset)
    return t.kind === 'word' && t.text === text
  }

  private isPunct(text: string, offset = 0): boolean {
    const t = this.peek(offset)
    return t.kind === 'punct' && t.text === text
  }

  private describe(t: CodeToken): string {
    return t.kind === 'eof' ? 'end of text' : `'${t.text}'`
  }

  private skipUnexpected(where: string): void {
    const t = this.take()
    this.sink.error(t.range, `Unexpected ${this.describe(t)} ${where}`)
  }

  private expectPunct(text: string): CodeToken | null {
    if (this.isPunct(text)) return this.take()
    this.sink.error(this.peek().range, `Expected '${text}' but found ${this.describe(this.peek())}`)
    return null
  }

  private string(what: string): CodeToken | null {
    if (this.peek().kind === 'string') return this.take()
    this.sink.error(this.peek().range, `Expected a "string" for ${what} but found ${this.describe(this.peek())}`)
    return null
  }

  // A name is a word, a "string" (for text that is not a word, like an impl target) or a number (a tuple field).
  private name(what: string): CodeToken | null {
    const k = this.peek().kind
    if (k === 'word' || k === 'string' || k === 'number') return this.take()
    this.sink.error(this.peek().range, `Expected a name for ${what} but found ${this.describe(this.peek())}`)
    return null
  }

  private number(what: string): number | null {
    if (this.peek().kind === 'number') return Number(this.take().text)
    this.sink.error(this.peek().range, `Expected a number for ${what} but found ${this.describe(this.peek())}`)
    return null
  }

  private topItem(): TopAst | null {
    const t = this.peek()
    if (t.kind === 'word') {
      if (t.text === 'external') return this.external()
      if (t.text === 'link') return this.link()
      if (t.text === 'problem') return this.problem()
      if (this.kindWords.has(t.text)) return this.node()
    }
    this.skipUnexpected('here; expected a node, external, link or problem')
    return null
  }

  private external(): ExternalAst | null {
    const kw = this.take()
    const name = this.name('the external')
    return name ? { type: 'external', name: name.text, range: kw.range } : null
  }

  private link(): LinkAst | null {
    const kw = this.take()
    const from = this.string('the link source')
    if (!from || !this.expectPunct('->')) return null
    const to = this.string('the link target')
    if (!to) return null
    const kind = this.peek()
    if (kind.kind !== 'word') return this.fail(`Expected a link kind but found ${this.describe(kind)}`, kind.range)
    this.take()
    const cert = this.peek()
    if (cert.kind !== 'word') return this.fail(`Expected 'proven' or 'approximate' but found ${this.describe(cert)}`, cert.range)
    this.take()
    let at: LinkAst['at'] = null
    if (this.isWord('at')) {
      this.take()
      const file = this.string('the file of the link')
      if (!file || !this.expectPunct(':')) return null
      const line = this.number('the line of the link')
      if (line === null) return null
      at = { file: file.text, line }
    }
    let count: number | null = null
    if (this.isWord('count')) {
      this.take()
      count = this.number('the link count')
      if (count === null) return null
    }
    return { type: 'link', from: from.text, to: to.text, kind: kind.text, certainty: cert.text, at, count, range: kw.range, fromRange: from.range, toRange: to.range, kindRange: kind.range, certaintyRange: cert.range }
  }

  // problem "message" [at "file" [: line]]
  private problem(): ProblemAst | null {
    const kw = this.take()
    const message = this.string('the problem text')
    if (!message) return null
    let file = ''
    let line: number | null = null
    if (this.isWord('at')) {
      this.take()
      const f = this.string('the file of the problem')
      if (!f) return null
      file = f.text
      if (this.isPunct(':')) {
        this.take()
        line = this.number('the line of the problem')
        if (line === null) return null
      }
    }
    return { type: 'problem', message: message.text, file, line, range: kw.range }
  }

  private fail(message: string, range: SourceRange): null {
    this.sink.error(range, message)
    return null
  }

  private node(): NodeAst | null {
    const kind = this.take()
    const name = this.name(`the ${kind.text}`)
    if (!name) return null
    const node: NodeAst = { type: 'node', kind: kind.text, name: name.text, facts: [], members: [], range: kind.range, nameRange: name.range }
    for (;;) {
      const fact = this.fact()
      if (fact === 'none') break
      if (fact) node.facts.push(fact)
    }
    if (this.isPunct('{')) this.block(node)
    return node
  }

  private block(node: NodeAst): void {
    const open = this.take()
    if (this.depth >= MAX_DEPTH) {
      this.sink.error(open.range, `Nested deeper than ${MAX_DEPTH} levels`)
      this.pos = this.tokens.length - 1
      return
    }
    this.depth++
    for (;;) {
      if (this.isPunct('}')) {
        this.take()
        break
      }
      if (this.peek().kind === 'eof') {
        this.sink.error(open.range, `Missing '}' for the block of ${node.name}`)
        break
      }
      const member = this.member()
      if (member) node.members.push(member)
    }
    this.depth--
  }

  private member(): MemberAst | null {
    const t = this.peek()
    if (t.kind === 'word') {
      if (MEMBER_WORDS.has(t.text)) return this.simpleMember()
      if (this.kindWords.has(t.text)) return this.node()
      if (t.text === 'external' || t.text === 'link') {
        this.sink.error(t.range, `'${t.text}' is allowed only at the top level, outside any { }`)
        if (t.text === 'link') this.link()
        else this.external()
        return null
      }
    }
    this.skipUnexpected('inside a block; expected a member')
    return null
  }

  // foreign NAME [(params)] [-> "type"] is a signature that sits in a module (a fn of an extern block).
  // field NAME : "type"   variant NAME [{ field ... }]   const|static|type NAME : "type" [line N]   signature NAME [(params)] [-> "type"]
  private simpleMember(): MemberAst | null {
    const kw = this.take()
    const name = this.name(`the ${kw.text}`)
    if (!name) return null
    if (kw.text === 'variant') return this.variant(name.text, kw.range)
    if (kw.text === 'signature' || kw.text === 'foreign') return this.signature(name.text, kw.range, kw.text)
    if (!this.expectPunct(':')) return null
    const type = this.string(`the type of ${name.text}`)
    if (!type) return null
    if (kw.text === 'field') return { type: 'field', name: name.text, valueType: type.text, range: kw.range }
    let line = 0
    if (this.isWord('line')) {
      this.take()
      const n = this.number('the line of the entry')
      if (n === null) return null
      line = n
    }
    return { type: kw.text as 'const', name: name.text, valueType: type.text, line, range: kw.range }
  }

  private variant(name: string, range: SourceRange): MemberAst {
    const fields: Param[] = []
    if (this.isPunct('{')) {
      const open = this.take()
      while (!this.isPunct('}')) {
        if (this.peek().kind === 'eof') {
          this.sink.error(open.range, `Missing '}' for the fields of variant ${name}`)
          break
        }
        if (!this.isWord('field')) {
          this.skipUnexpected('inside a variant; expected a field')
          continue
        }
        this.take()
        const n = this.name('the field')
        const type = n && this.expectPunct(':') ? this.string(`the type of ${n.text}`) : null
        if (n && type) fields.push({ name: n.text, type: type.text })
      }
      this.take()
    }
    return { type: 'variant', name, fields, range }
  }

  private signature(name: string, range: SourceRange, type: 'signature' | 'foreign'): MemberAst | null {
    const params = this.isPunct('(') ? this.params() : { key: 'params' as const, params: [] }
    if (!params) return null
    let returns: string | null = null
    if (this.isPunct('->')) {
      this.take()
      returns = this.string('the return type')?.text ?? null
      if (returns === null) return null
    }
    return { type, name, params: params.params, returns, range }
  }

  // Returns 'none' when the next token starts no fact, null when it did but was malformed.
  private fact(): FactAst | null | 'none' {
    const t = this.peek()
    if (t.kind === 'punct' && t.text === '(') return this.params()
    if (t.kind === 'punct' && t.text === '->') {
      this.take()
      const s = this.string('the return type')
      return s ? { key: 'returns', value: s.text, range: t.range } : null
    }
    if (t.kind !== 'word') return 'none'
    if (t.text === 'pub') return this.visibility()
    if (FLAGS.has(t.text)) {
      this.take()
      return { key: 'flag', name: t.text as 'async', range: t.range }
    }
    if (TEXT_FACTS.has(t.text)) {
      this.take()
      const s = t.text === 'lang' ? this.name('lang') : this.string(`'${t.text}'`)
      return s ? { key: 'text', name: t.text as 'doc', value: s.text, range: t.range } : null
    }
    if (t.text === 'lines') {
      this.take()
      const first = this.number('the first line')
      if (first === null || !this.expectPunct('-')) return null
      const last = this.number('the last line')
      return last === null ? null : { key: 'lines', first, last, range: t.range }
    }
    return 'none'
  }

  // `pub(crate)`, `pub(super)` and `pub(in "path")` read two tokens ahead so that `pub (a : "T")` stays a plain pub.
  private visibility(): FactAst | null {
    const pub = this.take()
    const vis = (value: Visibility): FactAst => ({ key: 'vis', value, range: pub.range })
    if (!this.isPunct('(')) return vis('pub')
    if (this.isPunct(')', 2) && (this.isWord('crate', 1) || this.isWord('super', 1))) {
      const which = this.peek(1).text
      this.pos += 3
      return vis(which === 'crate' ? 'pub(crate)' : 'pub(super)')
    }
    if (this.isWord('in', 1)) {
      this.pos += 2
      const path = this.string('the path of pub(in ...)')
      if (!path) return null
      this.expectPunct(')')
      return vis('pub(in path)')
    }
    return vis('pub')
  }

  private params(): Extract<FactAst, { key: 'params' }> | null {
    const open = this.take()
    const params: Param[] = []
    while (!this.isPunct(')')) {
      if (params.length > 0 && !this.expectPunct(',')) return null
      const name = this.name('a parameter')
      if (!name || !this.expectPunct(':')) return null
      const type = this.string(`the type of ${name.text}`)
      if (!type) return null
      params.push({ name: name.text, type: type.text })
    }
    this.take()
    return { key: 'params', params, range: open.range }
  }
}
