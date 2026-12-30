import {
  ANNOTATION_KINDS,
  RESOURCE_KINDS,
  TEXT_ATTRS,
  type AnnotationAttr,
  type AnnotationKindWord,
  type Attr,
  type CatalogKind,
  type ComponentItem,
  type DiagramDecl,
  type DiagramStmt,
  type E2eDecl,
  type EntryDecl,
  type File,
  type Item,
  type Listing,
  type ListingKind,
  type Name,
  type PortDecl,
  type ProjectDecl,
  type Ref,
  type ResourceBody,
  type ResourceDecl,
  type ResourceKindWord,
  type Str,
  type TestDecl,
  type TestsAttr,
  type TextAttrKey,
  type TypeDecl,
  type TypeExpr,
  type TypeShapeDecl,
  type VarDecl,
} from './Ast'
import { DiagnosticSink, spanOf, type SourceRange } from './diagnostics'
import type { Token } from './Lexer'
const ITEM_WORDS = new Set<string>(['type', 'exception', 'log', 'env', 'diagram', ...RESOURCE_KINDS])
const ATTR_WORDS = new Set<string>([...TEXT_ATTRS, 'contains', 'preview', ...ANNOTATION_KINDS])
const COMPONENT_WORDS = new Set<string>(['tests', 'in', 'out', 'throws', 'logs', 'env', 'config', 'var', 'inside', ...ATTR_WORDS])
const DIAGRAM_WORDS = new Set<string>(['use', 'box', 'diamond', 'frame', 'on'])
const isResourceKind = (w: string): w is ResourceKindWord => (RESOURCE_KINDS as readonly string[]).includes(w)
const isTextAttr = (w: string): w is TextAttrKey => (TEXT_ATTRS as readonly string[]).includes(w)
const isAnnotationKind = (w: string): w is AnnotationKindWord => (ANNOTATION_KINDS as readonly string[]).includes(w)
// Recursive descent over the tokens. Every word is an identifier where an identifier is expected, so a resource may be named
// `log`; a keyword only counts at the start of a statement, and there a word followed by `->` or `.` is a reference instead.
// A broken statement is reported, then skipped up to the next statement start, so later errors still show.
export class Parser {
  private readonly sink: DiagnosticSink
  private tokens: Token[] = []
  private pos = 0
  constructor(sink: DiagnosticSink) {
    this.sink = sink
  }
  parse(tokens: Token[]): File {
    this.tokens = tokens
    this.pos = 0
    const file: File = { project: null, items: [] }
    if (this.isWord('project') && !this.refAt(0)) file.project = this.projectDecl()
    while (!this.atEnd()) {
      const before = this.pos
      const item = this.item()
      if (item) file.items.push(item)
      else this.recover(ITEM_WORDS)
      if (this.pos === before) this.skipUnexpected()
    }
    return file
  }
  // --- token helpers ---
  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)]
  }
  private atEnd(): boolean {
    return this.peek().kind === 'eof'
  }
  private advance(): Token {
    const token = this.peek()
    if (!this.atEnd()) this.pos++
    return token
  }
  private isWord(text?: string, offset = 0): boolean {
    const t = this.peek(offset)
    return t.kind === 'word' && (text === undefined || t.text === text)
  }
  private isPunct(text: string, offset = 0): boolean {
    const t = this.peek(offset)
    return t.kind === 'punct' && t.text === text
  }
  // The word at `offset` starts a reference: `A -> B`, `A.port -> B`.
  private refAt(offset: number): boolean {
    return this.isPunct('->', offset + 1) || this.isPunct('.', offset + 1)
  }
  // A keyword at the start of a statement, not the first part of a reference.
  private isKeyword(text: string): boolean {
    return this.isWord(text) && !this.refAt(0)
  }
  private describe(t: Token): string {
    return t.kind === 'eof' ? 'end of text' : t.kind === 'string' ? 'a string' : `'${t.text}'`
  }
  private fail(expected: string): null {
    this.sink.error(this.peek().range, `Expected ${expected} but found ${this.describe(this.peek())}`)
    return null
  }
  private lastRange(): SourceRange {
    return this.tokens[Math.max(this.pos - 1, 0)].range
  }
  private since(start: SourceRange): SourceRange {
    return spanOf(start, this.lastRange())
  }
  private name(what: string): Name | null {
    if (!this.isWord()) return this.fail(what)
    const t = this.advance()
    return { value: t.text, range: t.range }
  }
  private str(what: string): Str | null {
    if (this.peek().kind !== 'string') return this.fail(what)
    const t = this.advance()
    return { value: t.text, range: t.range }
  }
  private optionalStr(): Str | null {
    return this.peek().kind === 'string' ? this.str('a string') : null
  }
  private punct(text: string, what = `'${text}'`): boolean {
    if (!this.isPunct(text)) {
      this.fail(what)
      return false
    }
    this.advance()
    return true
  }
  // Reports a missing `}` once, and does not consume anything.
  private close(openRange: SourceRange): void {
    if (this.isPunct('}')) this.advance()
    else this.sink.error(openRange, "Missing '}' for this block")
  }
  private nameList(what: string): Name[] | null {
    const names: Name[] = []
    do {
      const n = this.name(what)
      if (!n) return null
      names.push(n)
    } while (this.isPunct(',') && this.advance())
    return names
  }
  // --- recovery ---
  // Skips to the next statement start, a `}`, or the end. The caller has already consumed the broken token or knows it
  // started a statement, so progress is made.
  private recover(stops: ReadonlySet<string>): void {
    while (!this.atEnd() && !this.isPunct('}')) {
      if (this.isWord() && (stops.has(this.peek().text) || this.refAt(0))) return
      this.advance()
    }
  }
  private skipUnexpected(): void {
    this.sink.error(this.peek().range, `Unexpected ${this.describe(this.peek())}`)
    this.advance()
  }
  // Runs `parseOne` until the closing brace, guaranteeing progress on every pass.
  private statements(parseOne: () => void): void {
    while (!this.atEnd() && !this.isPunct('}')) {
      const before = this.pos
      parseOne()
      if (this.pos === before) this.skipUnexpected()
    }
  }
  // --- file level ---
  private projectDecl(): ProjectDecl | null {
    const start = this.advance().range
    const name = this.str('the project name in quotes')
    if (!name) return null
    const description = this.isKeyword('description') ? (this.advance(), this.str('a description in quotes')) : null
    return { name, description, range: this.since(start) }
  }
  private item(): Item | null {
    const t = this.peek()
    if (t.kind !== 'word') {
      this.skipUnexpected()
      return null
    }
    if (t.text === 'type') return this.typeDecl()
    if (t.text === 'exception' || t.text === 'log' || t.text === 'env') return this.catalogDecl(t.text)
    if (t.text === 'diagram') return this.diagramDecl()
    if (t.text === 'tests' && this.peek(1).kind === 'word' && this.peek(2).kind === 'string') return this.testsOf()
    if (isResourceKind(t.text)) return this.resourceDecl(t.text)
    this.skipUnexpected()
    return null
  }
  private typeDecl(): TypeDecl | null {
    const start = this.advance().range
    const name = this.name('a type name')
    if (!name) return null
    let shape: TypeShapeDecl = { kind: 'primitive' }
    if (this.isWord('enum')) {
      this.advance()
      const values = this.enumValues()
      if (!values) return null
      shape = { kind: 'enum', values }
    } else if (this.isWord('struct')) {
      this.advance()
      const fields = this.structFields()
      if (!fields) return null
      shape = { kind: 'struct', fields }
    }
    return { tag: 'type', name, shape, range: this.since(start) }
  }
  private enumValues(): Name[] | null {
    const open = this.peek().range
    if (!this.punct('{')) return null
    const values: Name[] = []
    this.statements(() => {
      const v = this.name('an enum value')
      if (v) values.push(v)
      else this.advance()
      if (this.isPunct(',')) this.advance()
    })
    this.close(open)
    return values
  }
  private structFields(): { name: Name; type: TypeExpr }[] | null {
    const open = this.peek().range
    if (!this.punct('{')) return null
    const fields: { name: Name; type: TypeExpr }[] = []
    this.statements(() => {
      const name = this.name('a field name')
      const type = name && this.punct(':') ? this.typeExpr() : null
      if (name && type) fields.push({ name, type })
      else this.recoverField()
      if (this.isPunct(',')) this.advance()
    })
    this.close(open)
    return fields
  }
  // A broken field ends at the next comma or brace.
  private recoverField(): void {
    while (!this.atEnd() && !this.isPunct(',') && !this.isPunct('}')) this.advance()
  }
  private catalogDecl(kind: CatalogKind): Item | null {
    const start = this.advance().range
    const name = this.name(`a ${kind} name`)
    if (!name) return null
    let note: Str | null = null
    if (kind === 'exception' && this.isWord('note')) {
      this.advance()
      note = this.str('the note in quotes')
      if (!note) return null
    }
    return { tag: 'catalog', kind, name, note, range: this.since(start) }
  }
  private typeExpr(): TypeExpr | null {
    const first = this.name('a type name')
    if (!first) return null
    const names = [first]
    while (this.isPunct('|')) {
      this.advance()
      const n = this.name('a type name after |')
      if (!n) return null
      names.push(n)
    }
    const nullable = this.isPunct('?')
    if (nullable) this.advance()
    return { names, nullable, range: spanOf(first.range, this.lastRange()) }
  }
  // `: Type` when a colon follows. `null` means there was none; `false` means the type after the colon is broken.
  private optionalType(): TypeExpr | null | false {
    if (!this.isPunct(':')) return null
    this.advance()
    return this.typeExpr() ?? false
  }
  // --- resources ---
  private resourceDecl(kind: ResourceKindWord): ResourceDecl | null {
    const start = this.advance().range
    const id = this.name(`a name for the ${kind}`)
    if (!id) return null
    const label = this.optionalStr()
    const attrs: Attr[] = []
    for (let attr = this.attr(); attr; attr = this.attr()) attrs.push(attr)
    let body: ResourceBody | null = null
    if (this.isPunct('{')) {
      body = this.resourceBody(kind)
    }
    return { tag: 'resource', kind, id, label, attrs, body, range: this.since(start) }
  }
  private resourceBody(kind: ResourceKindWord): ResourceBody | null {
    const open = this.peek().range
    if (kind !== 'component' && kind !== 'configuration') {
      this.sink.error(open, `A ${kind} has no block`)
      this.skipBlock()
      return null
    }
    this.advance()
    if (kind === 'component') {
      const items: ComponentItem[] = []
      this.statements(() => {
        const item = this.componentItem()
        if (item) items.push(item)
        else this.recover(COMPONENT_WORDS)
      })
      this.close(open)
      return { kind, items }
    }
    const entries: EntryDecl[] = []
    this.statements(() => {
      const entry = this.isWord('entry') ? this.entry() : this.fail("'entry'")
      if (entry) entries.push(entry)
      else this.recover(new Set(['entry']))
    })
    this.close(open)
    return { kind, entries }
  }
  // Skips a block that is not allowed here, so its contents do not produce more errors.
  private skipBlock(): void {
    let depth = 0
    do {
      if (this.isPunct('{')) depth++
      else if (this.isPunct('}')) depth--
      this.advance()
    } while (depth > 0 && !this.atEnd())
  }
  private attr(): Attr | null {
    const t = this.peek()
    if (this.isPunct(':')) {
      const start = this.advance().range
      const name = this.name('a type name')
      return name && { tag: 'type', name, range: this.since(start) }
    }
    // 	ests is a name elsewhere; it opens a block only when a file name in quotes follows.
    if (t.kind === 'word' && t.text === 'tests' && this.peek(1).kind === 'string') return this.tests()
    if (t.kind !== 'word' || !ATTR_WORDS.has(t.text)) return null
    if (isTextAttr(t.text)) {
      const start = this.advance().range
      const value = this.str(`a string after ${t.text}`)
      return value && { tag: 'text', key: t.text, value, range: this.since(start) }
    }
    if (t.text === 'contains') {
      const start = this.advance().range
      const names = this.nameList('a name to contain')
      return names && { tag: 'contains', names, range: this.since(start) }
    }
    if (t.text === 'preview') return { tag: 'preview', range: this.advance().range }
    return this.annotation()
  }
  private tests(): TestsAttr | null {
    return this.testsBlock(this.advance().range)
  }
  private testsOf(): Item | null {
    const start = this.advance().range
    const resource = this.name('a resource name')
    const block = resource && this.testsBlock(start)
    return block && { tag: 'testsOf', resource: resource, block, range: this.since(start) }
  }
  private testsBlock(start: SourceRange): TestsAttr | null {
    const file = this.str('the test file in quotes')
    const open = this.peek().range
    if (!file || !this.punct('{')) return null
    const tests: TestDecl[] = []
    this.statements(() => {
      const title = this.str('a test title in quotes')
      if (!title) return void this.advance()
      let note: Str | null = null
      if (this.isWord('note')) {
        this.advance()
        note = this.str('the note in quotes')
      }
      tests.push({ title, note })
      if (this.isPunct(',')) this.advance()
    })
    this.close(open)
    return { tag: 'tests', file, tests, range: this.since(start) }
  }
  private annotation(): AnnotationAttr | null {
    const t = this.advance()
    if (!isAnnotationKind(t.text)) return null
    const text = this.str(`the ${t.text} text in quotes`)
    if (!text) return null
    const done = this.isWord('done') && !this.refAt(0)
    if (done) this.advance()
    return { tag: 'annotation', kind: t.text, text, done, range: this.since(t.range) }
  }
  private componentItem(): ComponentItem | null {
    const t = this.peek()
    if (t.kind === 'word') {
      if (t.text === 'in' || t.text === 'out') return this.port(t.text)
      if (t.text === 'throws' || t.text === 'logs' || t.text === 'env' || t.text === 'config') return this.listing(t.text)
      if (t.text === 'var') return this.varDecl()
      if (t.text === 'inside') return this.inside()
    }
    return this.attr()
  }
  private port(direction: 'in' | 'out'): PortDecl | null {
    const start = this.advance().range
    const name = this.name(`a name for the ${direction} port`)
    if (!name) return null
    const type = this.optionalType()
    if (type === false) return null
    const port: PortDecl = { tag: 'port', direction, name, type, optional: false, multiple: false, validate: null, range: start }
    for (;;) {
      if (this.isWord('optional')) port.optional = (this.advance(), true)
      else if (this.isWord('multiple')) port.multiple = (this.advance(), true)
      else if (this.isWord('validate')) {
        this.advance()
        const rule = this.str('the validation rule in quotes')
        if (!rule) return null
        port.validate = rule
      } else break
    }
    port.range = this.since(start)
    return port
  }
  private listing(kind: ListingKind): Listing | null {
    const start = this.advance().range
    const names = this.nameList(`a name after ${kind}`)
    return names && { tag: 'listing', kind, names, range: this.since(start) }
  }
  private varDecl(): VarDecl | null {
    const start = this.advance().range
    const name = this.name('a variable name')
    if (!name) return null
    const type = this.optionalType()
    if (type === false) return null
    let format: Str | null = null
    if (this.isWord('format')) {
      this.advance()
      format = this.str('the format in quotes')
      if (!format) return null
    }
    return { tag: 'var', name, type, format, range: this.since(start) }
  }
  private inside(): ComponentItem | null {
    const start = this.advance().range
    const open = this.peek().range
    if (!this.punct('{')) return null
    const body = this.diagramBody()
    this.close(open)
    return { tag: 'inside', body, range: this.since(start) }
  }
  private entry(): EntryDecl | null {
    const start = this.advance().range
    const keyToken = this.peek()
    const key = keyToken.kind === 'string' ? this.str('a key') : this.name('a key')
    if (!key) return null
    const entry: EntryDecl = { tag: 'entry', key, type: null, default: null, options: null, section: null, note: null, defines: null, range: start }
    const type = this.optionalType()
    if (type === false) return null
    entry.type = type
    if (this.isPunct('=')) {
      this.advance()
      entry.default = this.str('the default value in quotes')
      if (!entry.default) return null
    }
    for (;;) {
      if (this.isWord('options')) {
        this.advance()
        entry.options = this.stringList()
        if (!entry.options) return null
      } else if (this.isWord('section')) {
        this.advance()
        entry.section = this.str('the section name in quotes')
        if (!entry.section) return null
      } else if (this.isWord('note')) {
        this.advance()
        entry.note = this.str('the note in quotes')
        if (!entry.note) return null
      } else if (this.isWord('defines')) {
        this.advance()
        entry.defines = this.name('an env variable name')
        if (!entry.defines) return null
      } else break
    }
    entry.range = this.since(start)
    return entry
  }
  private stringList(): Str[] | null {
    if (!this.punct('[')) return null
    const values: Str[] = []
    while (!this.atEnd() && !this.isPunct(']')) {
      const s = this.str('a string')
      if (!s) return null
      values.push(s)
      if (this.isPunct(',')) this.advance()
    }
    return this.punct(']') ? values : null
  }
  // --- diagrams ---
  private diagramDecl(): DiagramDecl | null {
    const start = this.advance().range
    // A quoted name suits an end-to-end test, which is named after its Playwright title.
    const name = this.peek().kind === 'string' ? this.str('a diagram name') : this.name('a diagram name')
    if (!name) return null
    const e2e = this.isWord('e2e') ? this.e2e() : null
    const open = this.peek().range
    if (!this.punct('{')) return null
    const body = this.diagramBody()
    this.close(open)
    return { tag: 'diagram', name, e2e, body, range: this.since(start) }
  }
  private e2e(): E2eDecl {
    const start = this.advance().range
    let file: Str | null = null
    if (this.isWord('file')) {
      this.advance()
      file = this.str('the spec file in quotes')
    }
    return { file, range: this.since(start) }
  }
  private diagramBody(): DiagramStmt[] {
    const body: DiagramStmt[] = []
    this.statements(() => {
      const stmt = this.diagramStmt()
      if (stmt) body.push(stmt)
      else this.recover(DIAGRAM_WORDS)
    })
    return body
  }
  private diagramStmt(): DiagramStmt | null {
    const t = this.peek()
    if (t.kind !== 'word') return null
    if (this.refAt(0)) return this.link()
    if (t.text === 'use') return this.use()
    if (t.text === 'box' || t.text === 'diamond') return this.shape(t.text)
    if (t.text === 'frame') return this.frame()
    if (t.text === 'on') return this.on()
    // A lone name that starts a link such as `A -> B` is a reference even when it is spelled like a keyword.
    return this.link()
  }
  private use(): DiagramStmt | null {
    const start = this.advance().range
    const resource = this.name('a resource name after use')
    if (!resource) return null
    let alias: Name | null = null
    if (this.isWord('as')) {
      this.advance()
      alias = this.name('an alias name')
      if (!alias) return null
    }
    return { tag: 'use', resource, alias, range: this.since(start) }
  }
  private shape(kind: 'box' | 'diamond'): DiagramStmt | null {
    const start = this.advance().range
    const id = this.name(`a name for the ${kind}`)
    return id && { tag: 'shape', kind, id, label: this.optionalStr(), range: this.since(start) }
  }
  private frame(): DiagramStmt | null {
    const start = this.advance().range
    const id = this.name('a name for the frame')
    if (!id) return null
    const label = this.optionalStr()
    if (!this.isWord('contains')) return this.fail("'contains' and the frame's members")
    this.advance()
    const members: Ref[] = []
    do {
      const ref = this.ref()
      if (!ref) return null
      members.push(ref)
    } while (this.isPunct(',') && this.advance())
    return { tag: 'frame', id, label, members, range: this.since(start) }
  }
  private on(): DiagramStmt | null {
    const start = this.advance().range
    const target = this.ref()
    if (!target) return null
    if (!isAnnotationKind(this.peek().text) || !this.isWord()) return this.fail('an annotation kind (decision, issue, todo, change, edge-case or assumption)')
    const annotation = this.annotation()
    return annotation && { tag: 'on', target, annotation, range: this.since(start) }
  }
  private link(): DiagramStmt | null {
    const start = this.peek().range
    const source = this.ref()
    if (!source) return null
    if (!this.punct('->')) return null
    const target = this.ref()
    if (!target) return null
    return { tag: 'link', source, target, label: this.optionalStr(), range: this.since(start) }
  }
  private ref(): Ref | null {
    const start = this.peek().range
    let self = false
    if (this.isWord('self') && this.isPunct('.', 1)) {
      this.advance()
      this.advance()
      self = true
    }
    const first = this.name('a name')
    if (!first) return null
    const parts = [first]
    while (this.isPunct('.') && this.isWord(undefined, 1)) {
      this.advance()
      parts.push(this.name('a name')!)
    }
    return { self, parts, range: this.since(start) }
  }
}
