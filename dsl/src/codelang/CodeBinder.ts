import { DiagnosticSink, type SourceRange } from '../language/diagnostics'
import { buildId, implName } from '../facts/factIds'
import type { Certainty, ConstFact, FactLink, FactList, FactNode, Field, LanguageProfile, NodeData, Problem, SelfForm, Signature, Variant } from '../facts/types'
import type { Draft } from './CodeTypes'
import type { FactAst, FileAst, LinkAst, MemberAst, NodeAst } from './CodeAst'

// Which kinds hold the facts and members that only some kinds can hold. Facts not listed here fit every kind.
const FACT_KINDS: Record<string, readonly string[]> = {
  async: ['function', 'method'],
  unsafe: ['function', 'method'],
  params: ['function', 'method'],
  returns: ['function', 'method'],
  self: ['method'],
  for: ['impl'],
}
// const and type are also the associated consts and types of a trait or impl.
const MEMBER_KINDS: Record<string, readonly string[]> = { field: ['struct'], variant: ['enum'], const: ['module', 'trait', 'impl'], static: ['module'], type: ['module', 'trait', 'impl'], signature: ['trait'], foreign: ['module'] }
const SELF_FORMS = new Set(['none', 'self', '&self', '&mut self'])
// The DSL writes link kinds with a hyphen and `uses` for `uses type`; the profile spells them with a space.
const LINK_KIND_ALIASES: Record<string, string> = { uses: 'uses type' }

const factName = (f: FactAst): string => (f.key === 'flag' || f.key === 'text' ? f.name : f.key === 'vis' ? 'pub' : f.key)

// Turns parsed files of one project into a FactList. Ids come from nesting, never from the text, and links are
// resolved last so a link may name a node that is written after it.
export class CodeBinder {
  private readonly nodes: FactNode[] = []
  private readonly profile: LanguageProfile
  private readonly sink: DiagnosticSink
  private readonly used = new Set<string>()
  private readonly externals = new Set<string>()
  private readonly kindByWord = new Map<string, string>()
  private root: FactNode | null = null

  constructor(profile: LanguageProfile, sink: DiagnosticSink) {
    this.profile = profile
    this.sink = sink
    for (const [key, spec] of Object.entries(profile.kinds)) if (key !== profile.externalKind) this.kindByWord.set(spec.label, key)
  }

  bind(files: readonly FileAst[]): FactList {
    for (const file of files) for (const item of file.items) if (item.type === 'node') this.bindRoot(item)
    for (const file of files) for (const item of file.items) if (item.type === 'external') this.bindExternal(item.name, item.range)
    const links: FactLink[] = []
    for (const file of files) for (const item of file.items) if (item.type === 'link') this.bindLink(item, links)
    const problems: Problem[] = []
    for (const file of files) for (const item of file.items) if (item.type === 'problem') problems.push({ file: item.file, line: item.line, message: item.message })
    return { language: this.root?.data.language ?? this.profile.language, root: this.root?.id ?? '', nodes: this.nodes, links, problems }
  }

  private bindRoot(ast: NodeAst): void {
    const key = this.kindByWord.get(ast.kind)
    if (key !== this.profile.rootKind) {
      this.sink.error(ast.range, `A ${ast.kind} must sit inside a ${this.profile.kinds[this.profile.rootKind].label}`)
      return
    }
    if (this.root) {
      this.sink.error(ast.range, `Only one ${ast.kind} is allowed in a project; '${this.root.id}' is already defined`)
      return
    }
    this.root = this.bindNode(ast, null, null)
  }

  private uniqueId(id: string): string {
    let out = id
    for (let n = 2; this.used.has(out); n++) out = `${id}#${n}`
    this.used.add(out)
    return out
  }

  private bindNode(ast: NodeAst, parent: FactNode | null, key: string | null): FactNode | null {
    const kind = key ?? this.kindByWord.get(ast.kind)
    if (kind === undefined) return null
    const draft = this.readFacts(ast, kind)
    const target = ast.name
    const trait = draft.forTrait
    const segment = kind === 'impl' ? implName(target, trait) : ast.name
    const id = this.uniqueId(parent ? buildId(parent.id, segment, this.profile.idSeparator) : segment)
    const node: FactNode = {
      id,
      kind,
      name: kind === 'impl' ? target : segment,
      parent: parent?.id ?? null,
      file: draft.file ?? parent?.file ?? '',
      lines: draft.lines ?? [0, 0],
      visibility: draft.visibility ?? 'private',
      attrs: draft.attrs,
      isTest: draft.isTest || (parent?.isTest ?? false),
      doc: draft.doc,
      data: {},
    }
    const index = this.nodes.push(node) - 1
    const members = this.readMembers(ast, node, kind)
    const full = { ...node, data: this.dataOf(kind, draft, members, target, trait) }
    this.nodes[index] = full
    return full
  }

  private readFacts(ast: NodeAst, kind: string): Draft {
    const d: Draft = { attrs: [], isTest: false, doc: null, visibility: null, file: null, lines: null, params: [], returns: null, selfForm: 'none', isAsync: false, isUnsafe: false, mayPanic: false, edition: null, lang: null, forTrait: null }
    const seen = new Set<string>()
    for (const fact of ast.facts) {
      const name = factName(fact)
      const allowed = FACT_KINDS[name]
      if (allowed && !allowed.includes(kind)) {
        this.sink.error(fact.range, `A ${ast.kind} cannot have '${name}'`)
        continue
      }
      if ((name === 'edition' || name === 'lang') && kind !== this.profile.rootKind) {
        this.sink.error(fact.range, `'${name}' belongs on the ${this.profile.kinds[this.profile.rootKind].label}`)
        continue
      }
      if (name !== 'attr' && seen.has(name)) this.sink.warning(fact.range, `'${name}' is given twice; the last one counts`)
      seen.add(name)
      this.apply(d, fact)
    }
    return d
  }

  private apply(d: Draft, f: FactAst): void {
    if (f.key === 'vis') d.visibility = f.value
    else if (f.key === 'params') d.params = f.params
    else if (f.key === 'returns') d.returns = f.value
    else if (f.key === 'lines') {
      if (f.last < f.first) this.sink.error(f.range, `Lines ${f.first}-${f.last} end before they start`)
      else d.lines = [f.first, f.last]
    } else if (f.key === 'flag') {
      if (f.name === 'async') d.isAsync = true
      else if (f.name === 'unsafe') d.isUnsafe = true
      else if (f.name === 'test') d.isTest = true
      else d.mayPanic = true
    } else if (f.name === 'attr') d.attrs = [...d.attrs, f.value]
    else if (f.name === 'self') {
      if (SELF_FORMS.has(f.value)) d.selfForm = f.value as SelfForm
      else this.sink.error(f.range, `Unknown self form '${f.value}'; use "self", "&self" or "&mut self"`)
    } else if (f.name === 'doc') d.doc = f.value
    else if (f.name === 'file') d.file = f.value.replace(/\\/g, '/')
    else if (f.name === 'edition') d.edition = f.value
    else if (f.name === 'for') d.forTrait = f.value
    else d.lang = f.value
  }

  private readMembers(ast: NodeAst, node: FactNode, kind: string): Members {
    const out: Members = { fields: [], variants: [], consts: [], signatures: [], foreign: [] }
    const spec = this.profile.kinds[kind]
    for (const member of ast.members) {
      if (member.type === 'node') this.bindChild(member, node, ast.kind, spec.contains)
      else this.bindSimple(member, kind, ast.kind, out)
    }
    return out
  }

  private bindChild(child: NodeAst, parent: FactNode, parentWord: string, contains: readonly string[]): void {
    const key = this.kindByWord.get(child.kind)
    if (key === undefined || !contains.includes(key)) {
      this.sink.error(child.range, `A ${parentWord} cannot contain a ${child.kind}`)
      return
    }
    this.bindNode(child, parent, key)
  }

  private bindSimple(m: Exclude<MemberAst, NodeAst>, kind: string, parentWord: string, out: Members): void {
    if (!MEMBER_KINDS[m.type].includes(kind)) this.sink.error(m.range, `A ${parentWord} cannot contain a ${m.type}`)
    else if (m.type === 'variant') out.variants.push({ name: m.name, fields: m.fields })
    else if (m.type === 'signature') out.signatures.push({ name: m.name, params: m.params, returns: m.returns })
    else if (m.type === 'foreign') out.foreign.push({ name: m.name, params: m.params, returns: m.returns })
    else if (m.type === 'field') out.fields.push({ name: m.name, type: m.valueType })
    else if (m.type === 'const' || m.type === 'static' || m.type === 'type') out.consts.push({ name: m.name, form: kind === 'module' ? m.type : (`assoc ${m.type}` as ConstFact['form']), type: m.valueType, line: m.line })
  }

  private dataOf(kind: string, d: Draft, m: Members, target: string, trait: string | null): NodeData {
    const data: { -readonly [K in keyof NodeData]: NodeData[K] } = {}
    if (kind === this.profile.rootKind) {
      data.language = d.lang ?? this.profile.language
      if (d.edition !== null) data.edition = d.edition
    }
    if (kind === 'module') data.consts = m.consts
    else if ((kind === 'trait' || kind === 'impl') && m.consts.length > 0) data.consts = m.consts
    if (kind === 'module' && m.foreign.length > 0) data.foreign = m.foreign
    if (kind === 'struct') data.fields = m.fields
    if (kind === 'enum') data.variants = m.variants
    if (kind === 'trait') data.signatures = m.signatures
    if (kind === 'impl') {
      data.target = target
      data.trait = trait
    }
    if (kind === 'function' || kind === 'method') {
      data.params = d.params
      data.returns = d.returns
      if (d.isAsync) data.isAsync = true
      if (d.isUnsafe) data.isUnsafe = true
    }
    if (kind === 'method') data.selfForm = d.selfForm
    if (d.mayPanic) data.mayPanic = true
    return data
  }

  private bindExternal(name: string, range: SourceRange): void {
    if (this.externals.has(name)) {
      this.sink.warning(range, `External '${name}' is given twice`)
      return
    }
    if (this.used.has(name)) {
      this.sink.error(range, `External '${name}' has the same id as a node`)
      return
    }
    this.externals.add(name)
    this.used.add(name)
    this.nodes.push({ id: name, kind: this.profile.externalKind, name, parent: null, file: '', lines: [0, 0], visibility: 'private', attrs: [], isTest: false, doc: null, data: {} })
  }

  private bindLink(ast: LinkAst, links: FactLink[]): void {
    const kind = this.linkKind(ast.kind)
    if (kind === null) this.sink.error(ast.kindRange, `Unknown link kind '${ast.kind}'; use ${this.profile.linkKinds.map((k) => k.replace(' ', '-')).join(', ')}`)
    if (ast.certainty !== 'proven' && ast.certainty !== 'approximate') this.sink.error(ast.certaintyRange, `Expected 'proven' or 'approximate' but found '${ast.certainty}'`)
    const fromOk = this.knows(ast.from, ast.fromRange)
    const toOk = this.knows(ast.to, ast.toRange)
    if (kind === null || !fromOk || !toOk || (ast.certainty !== 'proven' && ast.certainty !== 'approximate')) return
    links.push({ from: ast.from, to: ast.to, kind, certainty: ast.certainty as Certainty, file: ast.at?.file.replace(/\\/g, '/') ?? '', line: ast.at?.line ?? 0, ...(ast.count === null ? {} : { count: ast.count }) })
  }

  private knows(id: string, range: SourceRange): boolean {
    if (this.used.has(id)) return true
    this.sink.error(range, `Unknown id '${id}'`)
    return false
  }

  private linkKind(word: string): string | null {
    const spelled = LINK_KIND_ALIASES[word] ?? word.replace(/-/g, ' ')
    return this.profile.linkKinds.includes(spelled) ? spelled : null
  }
}

// `impl "Graph as Display"` is a trait impl; a plain string is the target type alone.

type Members = { fields: Field[]; variants: Variant[]; consts: ConstFact[]; signatures: Signature[]; foreign: Signature[] }
