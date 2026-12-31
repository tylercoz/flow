import type { Node, Tree } from 'web-tree-sitter'
import { buildId, dedupeIds, implName } from '../../facts/factIds'
import type { ConstFact, Field, FactNode, NodeData, Problem, SelfForm, Signature, Variant, Visibility } from '../../facts/types'
import type { ImplDecl, UseDecl } from './resolve'
import { Bindings, receiverOf } from './resolveReceiver'
import type { CallRef, TypeRef } from './resolveLinks'

/** What `parseCrate` needs from tree-sitter: the object `createRustParser` returns fits. */
export interface RustParserLike {
  parse(source: string): Tree | null
}

interface Scope {
  readonly file: string
  readonly dir: string // folder that holds this module's child files, '' for the package root
  readonly inline: boolean // inside an inline `mod x { }`: #[path] is relative to dir, not to the file's folder
  readonly module: string // id of the enclosing module
  readonly inTest: boolean
  readonly consts: ConstFact[]
  readonly foreign: Signature[] // fns of extern blocks, listed on the module
  readonly wrap: readonly string[] // attrs of items read out of a wrapper macro
  readonly errors: readonly ErrorSpan[] // syntax errors of this file, outside macro bodies
}

/** Byte range of a syntax error. */
interface ErrorSpan {
  readonly from: number
}

/** An item found by gather: where to read it, and the scope it was found in. */
interface Entry {
  readonly kids: readonly Node[]
  readonly idx: number
  readonly seg: string
  readonly scope: Scope
}

interface RefCtx {
  readonly file: string
  readonly module: string
  readonly impl: string | null
  readonly generics: readonly string[]
}

interface Meta {
  readonly attrs: string[]
  readonly doc: string | null
  readonly first: number
}

const MAX_SYNTAX_PROBLEMS = 20
// tree-sitter-rust does not know every token Rust lexes (`~` in anyhow's macros), so errors inside these are not reported.
const MACRO_BODIES = new Set(['macro_definition', 'token_tree', 'token_tree_pattern'])
// Cargo builds these folders as separate crates; their files are tests or examples, never part of src/.
const EXTRA_TARGETS = ['tests', 'benches', 'examples']
const ITEM_KINDS: Readonly<Record<string, string>> = {
  mod_item: 'module',
  struct_item: 'struct',
  enum_item: 'enum',
  trait_item: 'trait',
  function_item: 'function',
  impl_item: 'impl',
}
const CONST_FORMS: Readonly<Record<string, ConstFact['form']>> = { const_item: 'const', static_item: 'static', type_item: 'type' }
// A macro call at module level is read as items only when its tokens parse as nothing but items (the `cfg_fs! { pub mod fs; }` idiom).
const WRAPPED_WORDS = /\b(mod|fn|struct|enum|trait|impl|use|const|static|type)\b/
const NODE_WORDS = /\b(mod|fn|struct|enum|trait|impl)\b/
const ITEM_LIST = new Set([...Object.keys(ITEM_KINDS), ...Object.keys(CONST_FORMS), 'use_declaration', 'union_item', 'extern_crate_declaration', 'foreign_mod_item', 'attribute_item', 'inner_attribute_item', 'line_comment', 'block_comment', 'macro_invocation', 'macro_definition'])
const BODY_MEMBERS = new Set(['function_item', 'function_signature_item', 'const_item', 'type_item', 'associated_type', 'attribute_item', 'line_comment', 'block_comment', 'macro_invocation'])
const MAX_MACRO_DEPTH = 3
const NOT_A_FIELD = new Set(['visibility_modifier', 'attribute_item', 'line_comment', 'block_comment'])
const NAMED_TYPES = new Set(['type_identifier', 'scoped_type_identifier', 'generic_type'])
const PATH_HEADS = new Set(['identifier', 'type_identifier', 'self', 'super', 'crate'])

const squash = (n: Node): string => n.text.replace(/\s+/g, ' ').trim()
const line = (n: Node): number => n.startPosition.row + 1
const isComment = (n: Node): boolean => n.type === 'line_comment' || n.type === 'block_comment'
const isOuterDoc = (n: Node): boolean => (n.text.startsWith('///') && !n.text.startsWith('////')) || (n.text.startsWith('/**') && !n.text.startsWith('/***') && n.text !== '/**/')
const isInnerDoc = (n: Node): boolean => n.text.startsWith('//!') || n.text.startsWith('/*!')
const isTestAttr = (a: string): boolean => a === 'cfg(test)' || /(^|::)test$/.test(a)

/** First non-empty line of a run of doc comments. */
function docLine(comments: readonly Node[]): string | null {
  for (const c of comments) {
    const body = c.text.startsWith('/*') ? c.text.replace(/^\/\*[*!]?/, '').replace(/\*\/$/, '') : c.text.replace(/^\/\/[/!]/, '')
    for (const l of body.split('\n')) {
      const t = l.replace(/^\s*\*?/, '').trim()
      if (t) return t
    }
  }
  return null
}

const nestedOf = (n: number): { nestedItems?: number } => (n > 0 ? { nestedItems: n } : {})

/** Attributes and outer doc comments written right above `kids[idx]`. */
function metaOf(kids: readonly Node[], idx: number): Meta {
  const attrs: string[] = []
  const docs: Node[] = []
  let first = line(kids[idx])
  for (let j = idx - 1; j >= 0; j--) {
    const s = kids[j]
    if (s.type === 'attribute_item') attrs.unshift(s.text.replace(/^#\s*\[/, '').replace(/\]\s*$/, '').replace(/\s+/g, ''))
    else if (isComment(s) && isOuterDoc(s)) docs.unshift(s)
    else if (isComment(s) && !isInnerDoc(s)) continue // a plain comment between attributes and the item
    else break
    first = line(s)
  }
  return { attrs, doc: docLine(docs), first }
}

/** `//!` comments at the top of a file or inline module body. */
function innerDoc(container: Node): string | null {
  const docs: Node[] = []
  for (const c of container.namedChildren) {
    if (isComment(c) && isInnerDoc(c)) docs.push(c)
    else if (!isComment(c) && c.type !== 'inner_attribute_item') break
  }
  return docLine(docs)
}

function visibilityOf(item: Node): Visibility {
  const v = item.namedChildren.find((c) => c.type === 'visibility_modifier')
  if (!v) return 'private'
  const t = v.text.replace(/\s+/g, '')
  if (t === 'pub') return 'pub'
  if (t === 'pub(crate)') return 'pub(crate)'
  if (t === 'pub(super)') return 'pub(super)'
  if (t === 'pub(self)') return 'private'
  return 'pub(in path)'
}

function typeParamNames(n: Node | null): string[] {
  const names: string[] = []
  for (const c of n?.namedChildren ?? []) {
    const id = c.type === 'constrained_type_parameter' ? c.childForFieldName('left') : c.type === 'type_parameter' || c.type === 'const_parameter' ? c.childForFieldName('name') : null
    if (id) names.push(id.text)
  }
  return names
}

/** Paths of the types named inside a type, outermost first. */
function typePaths(n: Node, out: string[][]): void {
  switch (n.type) {
    case 'type_identifier':
      out.push([n.text])
      return
    case 'scoped_type_identifier':
      out.push(n.text.replace(/<[^<>]*>/g, '').split('::'))
      return
    case 'generic_type': {
      const t = n.childForFieldName('type')
      if (t) typePaths(t, out)
      for (const a of n.childForFieldName('type_arguments')?.namedChildren ?? []) typePaths(a, out)
      return
    }
    case 'type_binding': // `Item = X`: the name is not a type
      for (const c of n.namedChildren) if (c.type !== 'type_identifier') typePaths(c, out)
      return
    default:
      for (const c of n.namedChildren) typePaths(c, out)
  }
}

/** `a::<T>::f` without its generic arguments, as segments. */
function exprPath(text: string): string[] {
  let t = text
  for (let prev = ''; prev !== t; ) {
    prev = t
    t = t.replace(/(::)?<[^<>]*>/g, '')
  }
  return t.split('::')
}

function flattenUse(n: Node, prefix: readonly string[], out: { path: string[]; alias: string | null; glob: boolean }[]): void {
  const here = (text: string) => [...prefix, ...text.split('::').filter((s) => s)]
  switch (n.type) {
    case 'use_as_clause': {
      const p = n.childForFieldName('path')
      if (p) out.push({ path: here(p.text), alias: n.childForFieldName('alias')?.text ?? null, glob: false })
      return
    }
    case 'use_wildcard':
      out.push({ path: here(n.text.replace(/\*$/, '').replace(/::$/, '')), alias: null, glob: true })
      return
    case 'scoped_use_list': {
      const p = n.childForFieldName('path')
      const base = p ? here(p.text) : [...prefix]
      for (const c of n.childForFieldName('list')?.namedChildren ?? []) flattenUse(c, base, out)
      return
    }
    case 'use_list':
      for (const c of n.namedChildren) flattenUse(c, prefix, out)
      return
    default: {
      const path = here(n.text)
      if (path.length > 1 && path[path.length - 1] === 'self') path.pop() // `a::{self}` names `a`
      out.push({ path, alias: null, glob: false })
    }
  }
}

interface CallState { from: string; ctx: RefCtx; panic: boolean; nested: number; bindings: Bindings | null }

export class Collector {
  readonly nodes: FactNode[] = []
  readonly uses: UseDecl[] = []
  readonly impls: ImplDecl[] = []
  readonly types: TypeRef[] = []
  readonly calls: CallRef[] = []
  readonly problems: Problem[] = []
  readonly read = new Set<string>() // files whose text was parsed
  readonly skippedMacros: Problem[] = [] // module-level macro calls that hold items but were not read

  private readonly macroFns = new Map<string, { visibility: Visibility; isUnsafe: boolean }>() // fn-writing macro_rules by name
  private macroRules = 0 // `macro_rules!` seen by the current gather
  private readonly files: ReadonlyMap<string, string>
  private readonly active: string[] = [] // module files being read, to stop #[path] loops
  private readonly parser: RustParserLike

  constructor(files: ReadonlyMap<string, string>, parser: RustParserLike) {
    this.files = files
    this.parser = parser
  }

  /** Adds the root node and everything below it. `rootFile` is null when the package has none. */
  readCrate(name: string, edition: string | undefined, rootFile: string | null): void {
    const consts: ConstFact[] = []
    const foreign: Signature[] = []
    const data: NodeData = { language: 'rust', ...(edition ? { edition } : {}), consts }
    const text = rootFile === null ? '' : (this.files.get(rootFile) ?? '')
    const node: FactNode = { id: name, kind: 'package', name, parent: null, file: rootFile ?? '', lines: [1, lineCount(text)], visibility: 'pub', attrs: [], isTest: false, doc: null, data }
    this.nodes.push(node)
    if (rootFile === null) {
      this.problems.push({ file: '', line: null, message: 'no src/lib.rs or src/main.rs' })
      return
    }
    this.active.push(rootFile)
    const doc = this.withTree(rootFile, text, (root, errors) => {
      this.container(root, name, { file: rootFile, dir: dirname(rootFile), inline: false, module: name, inTest: false, consts, foreign, wrap: [], errors })
      return innerDoc(root)
    })
    this.active.pop()
    if (doc) this.nodes[0] = { ...this.nodes[0], doc }
    this.withForeign(0, foreign)
    this.applyMacroFns()
    this.readTargets(name)
  }

  /** In `ffi_fn! { fn f() {} }` the tokens hold no `pub`: the macro writes `pub extern fn`, so remember what it writes. */
  private noteMacroFn(def: Node): void {
    const name = def.childForFieldName('name')?.text
    const m = name ? /\b(pub(?:\s*\([^)]*\))?)\s+((?:(?:extern(?:\s+"[^"]*")?|unsafe|async|const)\s+)*)fn\s+\$/.exec(def.text) : null
    if (!name || !m) return
    const visibility = m[1].replace(/\s+/g, '') as Visibility // pub, pub(crate), pub(super); pub(in x) keeps its text
    this.macroFns.set(name, { visibility: visibility.startsWith('pub(in') ? 'pub(in path)' : visibility, isUnsafe: /\bunsafe\b/.test(m[2]) })
  }

  /** Gives macro-written fns that show no visibility of their own the one their macro writes. Runs last: the macro may live in a later file. */
  private applyMacroFns(): void {
    this.nodes.forEach((n, i) => {
      if (n.kind !== 'function' || n.visibility !== 'private') return
      const w = this.macroFns.get((n.attrs.find((a) => a.startsWith('macro:')) ?? '').slice(6))
      if (w) this.nodes[i] = { ...n, visibility: w.visibility, data: { ...n.data, ...(w.isUnsafe ? { isUnsafe: true } : {}) } }
    })
  }

  /** Keeps the fns of `extern { }` blocks on the module node; no key when there are none. */
  private withForeign(at: number, foreign: readonly Signature[]): void {
    if (foreign.length > 0) this.nodes[at] = { ...this.nodes[at], data: { ...this.nodes[at].data, foreign } }
  }

  /**
   * `tests/x.rs`, `benches/x.rs` and `examples/x.rs` become test modules under a folder module whose id ends in `#target`
   * (`crate::tests#target::x`), so a real `mod tests` can never share an id. A `-` in a file name becomes `_` in the id only.
   */
  private readTargets(crate: string): void {
    for (const folder of EXTRA_TARGETS) {
      const paths = [...this.files.keys()].filter((p) => p.startsWith(`${folder}/`) && p.endsWith('.rs') && !p.slice(folder.length + 1).includes('/'))
      if (paths.length === 0) continue
      const folderId = buildId(crate, `${folder}#target`)
      this.nodes.push({ id: folderId, kind: 'module', name: folder, parent: crate, file: paths[0], lines: [1, 1], visibility: 'private', attrs: [], isTest: true, doc: null, data: { consts: [] } })
      const stems = paths.map((p) => p.slice(folder.length + 1, -3))
      const ids = dedupeIds(stems.map((s) => buildId(folderId, s.replace(/-/g, '_'))))
      paths.forEach((path, i) => {
        const text = this.files.get(path) ?? ''
        const consts: ConstFact[] = []
        const foreign: Signature[] = []
        const at = this.nodes.length
        const node: FactNode = { id: ids[i], kind: 'module', name: stems[i], parent: folderId, file: path, lines: [1, lineCount(text)], visibility: 'private', attrs: [], isTest: true, doc: null, data: { consts } }
        this.nodes.push(node)
        const doc = this.withTree(path, text, (root, errors) => {
          // Each target is its own crate root, so its `mod x;` files sit beside it.
          this.active.push(path)
          this.container(root, ids[i], { file: path, dir: dirname(path), inline: false, module: ids[i], inTest: true, consts, foreign, wrap: [], errors })
          this.active.pop()
          return innerDoc(root)
        })
        if (doc) this.nodes[at] = { ...this.nodes[at], doc }
        this.withForeign(at, foreign)
      })
    }
  }

  /** Parses `text`, runs `fn` on the root with its syntax errors, then frees the tree. Records the errors as problems; returns undefined when there is no tree. */
  private withTree<T>(path: string, text: string, fn: (root: Node, errors: readonly ErrorSpan[]) => T): T | undefined {
    this.read.add(path)
    const tree = this.parser.parse(text)
    if (!tree) {
      this.problems.push({ file: path, line: null, message: 'could not parse file' })
      return undefined
    }
    try {
      return fn(tree.rootNode, this.reportSyntax(path, tree.rootNode))
    } finally {
      tree.delete() // wasm memory is not garbage collected
    }
  }

  /** Records each syntax error outside macro bodies (the first 20) and returns their spans. */
  private reportSyntax(path: string, root: Node): ErrorSpan[] {
    const found = syntaxErrors(root)
    found.slice(0, MAX_SYNTAX_PROBLEMS).forEach((n) => this.problems.push({ file: path, line: line(n), message: n.isMissing ? `syntax error: missing "${n.type}"` : 'syntax error' }))
    if (found.length > MAX_SYNTAX_PROBLEMS) this.problems.push({ file: path, line: null, message: `${found.length - MAX_SYNTAX_PROBLEMS} more syntax errors` })
    return found.map((n) => ({ from: n.startIndex }))
  }

  private container(node: Node, parentId: string, scope: Scope): void {
    const items: Entry[] = []
    const trees: Tree[] = [] // sub-trees of wrapper macros: they must outlive the items read from them
    try {
      this.macroRules = 0
      this.gather(node, scope, items, trees, 0)
      // Read before the items below: their own containers reset the counter.
      if (this.macroRules > 0) {
        const at = this.nodes.findLastIndex((n) => n.id === parentId)
        this.nodes[at] = { ...this.nodes[at], data: { ...this.nodes[at].data, macroRules: this.macroRules } }
      }
      // Ids are made over all items of the module at once, so two `cfg_*! { fn pick() {} }` branches become `pick` and `pick#2`.
      const ids = dedupeIds(items.map((i) => buildId(parentId, i.seg)))
      const from = this.nodes.length
      items.forEach((it, k) => this.item(it.kids, it.idx, ids[k], parentId, it.scope))
      for (let i = from; i < this.nodes.length; i++) {
        // Two impls with one label (`impl Backtrace` under two cfgs) must read differently on the chart: add the cfg, or the id's `#n`.
        const n = this.nodes[i]
        const suffix = n.kind === 'impl' && n.parent === parentId ? n.id.slice(buildId(parentId, n.name).length) : ''
        if (suffix) this.nodes[i] = { ...n, name: `${n.name} ${n.attrs.find((a) => a.startsWith('cfg(')) ?? suffix}` }
      }
    } finally {
      for (const t of trees) t.delete()
    }
  }

  private gather(node: Node, scope: Scope, items: Entry[], trees: Tree[], depth: number): void {
    const kids = node.namedChildren
    kids.forEach((child, idx) => {
      if (child.type in ITEM_KINDS && !isBroken(child, scope.errors)) items.push({ kids, idx, seg: child.type === 'impl_item' ? implSegment(child) : (child.childForFieldName('name')?.text ?? ''), scope })
      else if (child.type in CONST_FORMS) scope.consts.push({ name: child.childForFieldName('name')?.text ?? '', form: CONST_FORMS[child.type], type: squash(child.childForFieldName('type') ?? child), line: line(child) })
      else if (child.type === 'macro_definition') {
        this.macroRules++
        this.noteMacroFn(child)
      }
      else if (child.type === 'use_declaration') this.readUse(child, scope)
      else if (child.type === 'foreign_mod_item') this.readForeign(child, scope)
      else if (child.type === 'macro_invocation') this.wrapper(child, scope, items, trees, depth)
      else if (child.type === 'expression_statement' && child.namedChildren[0]?.type === 'macro_invocation') this.wrapper(child.namedChildren[0], scope, items, trees, depth)
    })
  }

  /**
   * `cfg_fs! { pub mod fs; }`: re-parses the tokens as items when they are nothing but items. Never expands a macro, so a call that
   * is not a plain list of items (`bitflags! { struct A: u32 { .. } }`) is left alone and reported.
   */
  private wrapper(call: Node, scope: Scope, items: Entry[], trees: Tree[], depth: number): void {
    const name = call.childForFieldName('macro')?.text.split('::').pop() ?? ''
    const tt = call.namedChildren.find((c) => c.type === 'token_tree')
    if (!tt || !WRAPPED_WORDS.test(tt.text)) return
    const tree = depth < MAX_MACRO_DEPTH ? this.parser.parse('\n'.repeat(tt.startPosition.row) + tt.text.slice(1, -1)) : null // blank lines keep the line numbers
    const root = tree?.rootNode
    if (tree && root && syntaxErrors(root).length === 0 && root.namedChildren.every((c) => ITEM_LIST.has(c.type) || (c.type === 'expression_statement' && c.namedChildren[0]?.type === 'macro_invocation'))) {
      trees.push(tree)
      const inner = root.namedChildren.filter((c) => c.type === 'inner_attribute_item').map((c) => c.text.replace(/^#!\s*\[/, '').replace(/\]\s*$/, '').replace(/\s+/g, ''))
      this.gather(root, { ...scope, errors: [], wrap: [...inner, `macro:${name}`] }, items, trees, depth + 1)
      return
    }
    tree?.delete()
    if (NODE_WORDS.test(tt.text) && !this.skippedMacros.some((p) => p.file === scope.file && p.line === line(call))) this.skippedMacros.push({ file: scope.file, line: line(call), message: `macro ${name}! holds items but is not a list of Rust items; not read` })
  }

  /**
   * The members of an `impl` or `trait` body, with each `cfg_net! { pub fn bind() {} }` call replaced by the members its tokens
   * parse to (read as the body of a dummy impl or trait). A call that does not parse as members is listed as skipped.
   */
  private bodyKids(body: Node | null, form: 'impl' | 'trait', scope: Scope, trees: Tree[], depth = 0): Node[] {
    const out: Node[] = []
    for (const c of body?.namedChildren ?? []) {
      if (c.type !== 'macro_invocation') {
        out.push(c)
        continue
      }
      const tt = c.namedChildren.find((k) => k.type === 'token_tree')
      if (!tt || !WRAPPED_WORDS.test(tt.text)) continue
      const tree = depth < MAX_MACRO_DEPTH ? this.parser.parse(`${'\n'.repeat(tt.startPosition.row)}${form} _ {${tt.text.slice(1, -1)}\n}`) : null
      const dummy = tree?.rootNode.namedChildren[0]
      const members = dummy?.childForFieldName('body')
      if (tree && tree.rootNode.namedChildren.length === 1 && members && syntaxErrors(tree.rootNode).length === 0 && members.namedChildren.every((m) => BODY_MEMBERS.has(m.type))) {
        trees.push(tree)
        out.push(...this.bodyKids(members, form, scope, trees, depth + 1))
        continue
      }
      tree?.delete()
      if (NODE_WORDS.test(tt.text) && !this.skippedMacros.some((p) => p.file === scope.file && p.line === line(c))) {
        const name = c.childForFieldName('macro')?.text.split('::').pop() ?? ''
        this.skippedMacros.push({ file: scope.file, line: line(c), message: `macro ${name}! in an impl or trait holds items but is not a list of Rust items; not read` })
      }
    }
    return out
  }

  /** `extern "C" { fn f(); static S: T; }`: the fns are listed on the module, the statics join its consts. */
  private readForeign(block: Node, scope: Scope): void {
    for (const f of block.childForFieldName('body')?.namedChildren ?? []) {
      if (f.type === 'function_signature_item') {
        const params: Field[] = []
        for (const p of f.childForFieldName('parameters')?.namedChildren ?? []) {
          if (p.type === 'parameter') params.push({ name: p.childForFieldName('pattern')?.text ?? '', type: squash(p.childForFieldName('type') ?? p) })
        }
        const ret = f.childForFieldName('return_type')
        scope.foreign.push({ name: f.childForFieldName('name')?.text ?? '', params, returns: ret ? squash(ret) : null })
      } else if (f.type === 'static_item') {
        scope.consts.push({ name: f.childForFieldName('name')?.text ?? '', form: 'static', type: squash(f.childForFieldName('type') ?? f), line: line(f) })
      }
    }
  }

  private readUse(n: Node, scope: Scope): void {
    const arg = n.childForFieldName('argument')
    if (!arg) return
    const flat: { path: string[]; alias: string | null; glob: boolean }[] = []
    flattenUse(arg, [], flat)
    for (const f of flat) this.uses.push({ module: scope.module, path: f.path, alias: f.alias === '_' ? null : f.alias, glob: f.glob, file: scope.file, line: line(n) })
  }

  private make(id: string, kind: string, item: Node, parent: string, scope: Scope, m: Meta, data: NodeData, visibility: Visibility = visibilityOf(item), file = scope.file): FactNode {
    const isTest = scope.inTest || m.attrs.some(isTestAttr)
    const node: FactNode = { id, kind, name: item.type === 'impl_item' ? implSegment(item) : (item.childForFieldName('name')?.text ?? ''), parent, file, lines: [m.first, item.endPosition.row + 1], visibility, attrs: scope.wrap.length > 0 ? [...m.attrs, ...scope.wrap] : m.attrs, isTest, doc: m.doc, data }
    this.nodes.push(node)
    return node
  }

  private item(kids: readonly Node[], idx: number, id: string, parent: string, scope: Scope): void {
    const item = kids[idx]
    const m = metaOf(kids, idx)
    const ctx: RefCtx = { file: scope.file, module: scope.module, impl: null, generics: [] }
    switch (item.type) {
      case 'mod_item':
        return this.module(item, id, parent, scope, m)
      case 'struct_item': {
        const fields = this.fields(item.childForFieldName('body'), id, ctx)
        this.make(id, 'struct', item, parent, scope, m, { fields })
        return
      }
      case 'enum_item': {
        const variants: Variant[] = []
        for (const v of item.childForFieldName('body')?.namedChildren ?? []) {
          if (v.type === 'enum_variant') variants.push({ name: v.childForFieldName('name')?.text ?? '', fields: this.fields(v.childForFieldName('body'), id, ctx) })
        }
        this.make(id, 'enum', item, parent, scope, m, { variants })
        return
      }
      case 'trait_item': {
        const generics = typeParamNames(item.childForFieldName('type_parameters'))
        const signatures: Signature[] = []
        const trees: Tree[] = [] // sub-trees of macros in the body: they outlive the signatures read from them
        try {
          const members = this.bodyKids(item.childForFieldName('body'), 'trait', scope, trees)
          for (const f of members) {
            if (f.type !== 'function_signature_item' && f.type !== 'function_item') continue
            const s = this.signature(f, id, { ...ctx, generics: [...generics, ...typeParamNames(f.childForFieldName('type_parameters'))] })
            signatures.push({ name: f.childForFieldName('name')?.text ?? '', params: s.params, returns: s.returns })
          }
          const consts = assocItems(members)
          this.make(id, 'trait', item, parent, scope, m, { signatures, ...(consts.length > 0 ? { consts } : {}) })
        } finally {
          for (const t of trees) t.delete()
        }
        return
      }
      case 'function_item': {
        const s = this.signature(item, id, { ...ctx, generics: typeParamNames(item.childForFieldName('type_parameters')) })
        this.make(id, 'function', item, parent, scope, m, { params: s.params, returns: s.returns, isAsync: s.isAsync, isUnsafe: s.isUnsafe, mayPanic: s.mayPanic, ...nestedOf(s.nested) })
        return
      }
      case 'impl_item':
        return this.impl(item, id, parent, scope, m)
    }
  }

  private module(item: Node, id: string, parent: string, scope: Scope, m: Meta): void {
    const name = item.childForFieldName('name')?.text ?? ''
    const body = item.childForFieldName('body')
    const consts: ConstFact[] = []
    const foreign: Signature[] = []
    const data: NodeData = { consts }
    const attr = pathAttr(m.attrs)
    if (body) {
      const node = this.make(id, 'module', item, parent, scope, { ...m, doc: m.doc ?? innerDoc(body) }, data)
      const at = this.nodes.length - 1
      this.container(body, id, { ...scope, dir: join(scope.dir, attr ?? name), inline: true, module: id, inTest: node.isTest, consts, foreign, wrap: [] })
      this.withForeign(at, foreign)
      return
    }
    // A #[path] is relative to the file's folder, or to the inline module's folder inside `mod x { }` (Rust Reference, "The path attribute").
    const path = attr === null ? [join(scope.dir, `${name}.rs`), join(scope.dir, name, 'mod.rs')].find((p) => this.files.has(p)) : normalize(join(scope.inline ? scope.dir : dirname(scope.file), attr))
    if (!path || !this.files.has(path)) {
      this.make(id, 'module', item, parent, scope, m, data)
      this.problems.push({ file: scope.file, line: line(item), message: `file not found for module ${name}${attr === null ? '' : ` (path "${attr}")`}` })
      return
    }
    // cfg_a! { mod x; } cfg_b! { mod x; }: one module, read once, not once per cfg branch.
    if (this.nodes.some((n) => n.kind === 'module' && n.file === path && n.parent === parent && n.name === name)) return
    if (this.active.includes(path)) {
      this.make(id, 'module', item, parent, scope, m, data)
      this.problems.push({ file: scope.file, line: line(item), message: `module file loop: ${path}` })
      return
    }
    const text = this.files.get(path) ?? ''
    // foo/mod.rs and foo.rs both keep their child files in foo/; a #[path] file keeps them beside itself.
    const dir = attr !== null || path.endsWith('/mod.rs') ? dirname(path) : path.slice(0, -3)
    const at = this.nodes.length
    const node = this.make(id, 'module', item, parent, scope, m, data, visibilityOf(item), path)
    this.active.push(path)
    const doc = this.withTree(path, text, (root, errors) => {
      this.container(root, id, { file: path, dir, inline: false, module: id, inTest: node.isTest, consts, foreign, wrap: [], errors })
      return innerDoc(root)
    })
    this.active.pop()
    // The module spans its whole file, and the file's //! doc counts when the mod foo; line has none.
    this.nodes[at] = { ...this.nodes[at], lines: [1, lineCount(text)], doc: m.doc ?? doc ?? null }
    this.withForeign(at, foreign)
  }

  private impl(item: Node, id: string, parent: string, scope: Scope, m: Meta): void {
    const targetNode = item.childForFieldName('type')
    const traitNode = item.childForFieldName('trait')
    const generics = typeParamNames(item.childForFieldName('type_parameters'))
    const target = targetNode ? squash(targetNode) : '?'
    const trait = traitNode ? squash(traitNode) : null
    const paths: string[][] = []
    if (targetNode && NAMED_TYPES.has(peelRef(targetNode).type)) typePaths(peelRef(targetNode), paths)
    const traitPaths: string[][] = []
    if (traitNode && NAMED_TYPES.has(traitNode.type)) typePaths(traitNode, traitPaths)
    this.impls.push({ id, module: scope.module, target: paths[0] ?? null, trait: traitPaths[0] ?? null, generics, file: scope.file, line: line(item) })
    const trees: Tree[] = [] // sub-trees of macros in the body: they outlive the methods read from them
    try {
      this.implMembers(item, id, parent, scope, m, { target, trait, generics }, trees)
    } finally {
      for (const t of trees) t.delete()
    }
  }

  private implMembers(item: Node, id: string, parent: string, scope: Scope, m: Meta, h: { target: string; trait: string | null; generics: readonly string[] }, trees: Tree[]): void {
    const { target, trait, generics } = h
    const kids = this.bodyKids(item.childForFieldName('body'), 'impl', scope, trees)
    const consts = assocItems(kids)
    const node = this.make(id, 'impl', item, parent, scope, m, { target, trait, ...(consts.length > 0 ? { consts } : {}) }, 'pub')
    const fns = kids.map((c, idx) => ({ c, idx })).filter((k) => k.c.type === 'function_item')
    const ids = dedupeIds(fns.map((f) => buildId(id, f.c.childForFieldName('name')?.text ?? '')))
    const inner: Scope = { ...scope, inTest: node.isTest, wrap: [] }
    fns.forEach((f, k) => {
      const fm = metaOf(kids, f.idx)
      const ctx: RefCtx = { file: scope.file, module: scope.module, impl: id, generics: [...generics, ...typeParamNames(f.c.childForFieldName('type_parameters'))] }
      const s = this.signature(f.c, ids[k], ctx)
      this.make(ids[k], 'method', f.c, id, inner, fm, { params: s.params, returns: s.returns, isAsync: s.isAsync, isUnsafe: s.isUnsafe, selfForm: s.selfForm, mayPanic: s.mayPanic, ...nestedOf(s.nested) }, trait ? 'pub' : visibilityOf(f.c))
    })
  }

  private fields(body: Node | null, from: string, ctx: RefCtx): Field[] {
    const out: Field[] = []
    if (body?.type === 'field_declaration_list') {
      for (const f of body.namedChildren) {
        const t = f.type === 'field_declaration' ? f.childForFieldName('type') : null
        if (t) {
          out.push({ name: f.childForFieldName('name')?.text ?? '', type: squash(t) })
          this.typeRefs(t, from, ctx, 'type')
        }
      }
    } else if (body?.type === 'ordered_field_declaration_list') {
      for (const t of body.namedChildren.filter((c) => !NOT_A_FIELD.has(c.type))) {
        out.push({ name: String(out.length), type: squash(t) })
        this.typeRefs(t, from, ctx, 'type')
      }
    }
    return out
  }

  private typeRefs(t: Node, from: string, ctx: RefCtx, role: TypeRef['role']): void {
    const paths: string[][] = []
    typePaths(t, paths)
    paths.forEach((path, i) => this.types.push({ from, module: ctx.module, impl: ctx.impl, generics: ctx.generics, path, role: i === 0 ? role : 'type', file: ctx.file, line: line(t) }))
  }

  private returnRefs(t: Node, from: string, ctx: RefCtx): void {
    if (t.type === 'generic_type') {
      const name = t.childForFieldName('type')
      const args = (t.childForFieldName('type_arguments')?.namedChildren ?? []).filter((a) => a.type !== 'lifetime')
      if (name && exprPath(name.text).pop() === 'Result' && (args.length === 1 || args.length === 2)) {
        if (args.length === 1) this.types.push({ from, module: ctx.module, impl: ctx.impl, generics: ctx.generics, path: exprPath(name.text), role: 'errorAlias', file: ctx.file, line: line(t) })
        else this.typeRefs(args[1], from, ctx, 'error')
        this.typeRefs(args[0], from, ctx, 'type')
        return
      }
    }
    this.typeRefs(t, from, ctx, 'type')
  }

  private signature(fn: Node, from: string, ctx: RefCtx) {
    const params: Field[] = []
    let selfForm: SelfForm = 'none'
    for (const p of fn.childForFieldName('parameters')?.namedChildren ?? []) {
      if (p.type === 'self_parameter') selfForm = p.text.includes('&') ? (p.text.includes('mut') ? '&mut self' : '&self') : 'self'
      else if (p.type === 'parameter') {
        const t = p.childForFieldName('type')
        params.push({ name: p.childForFieldName('pattern')?.text ?? '', type: t ? squash(t) : '' })
        if (t) this.typeRefs(t, from, ctx, 'type')
      }
    }
    const ret = fn.childForFieldName('return_type')
    if (ret) this.returnRefs(ret, from, ctx)
    const mods = fn.namedChildren.find((c) => c.type === 'function_modifiers')?.text ?? ''
    const body = fn.childForFieldName('body')
    const st: CallState = { from, ctx, panic: false, nested: 0, bindings: body ? new Bindings(fn) : null }
    if (body) this.walk(body, st, false)
    return { params, returns: ret ? squash(ret) : null, isAsync: /\basync\b/.test(mods), isUnsafe: /\bunsafe\b/.test(mods), selfForm, mayPanic: st.panic, nested: st.nested }
  }

  private walk(n: Node, st: CallState, inClosure: boolean): void {
    switch (n.type) {
      case 'mod_item': // a module inside a body is not a node
        return
      case 'function_item':
      case 'struct_item':
      case 'enum_item':
      case 'trait_item':
      case 'impl_item': // counted for the info panel; their calls still belong to this fn
        st.nested++
        break
      case 'closure_expression':
        inClosure = true
        break
      case 'let_declaration': {
        const t = n.childForFieldName('type')
        if (t) this.typeRefs(t, st.from, st.ctx, 'type')
        break
      }
      case 'try_expression':
        st.panic = true
        break
      case 'call_expression':
        this.call(n, st, inClosure)
        break
      case 'macro_invocation': {
        if (n.childForFieldName('macro')?.text.split('::').pop() === 'panic') st.panic = true
        for (const c of n.namedChildren) if (c.type === 'token_tree') this.tokens(c, st, inClosure)
        return
      }
    }
    for (const c of n.namedChildren) this.walk(c, st, inClosure)
  }

  private call(n: Node, st: CallState, inClosure: boolean): void {
    let f = n.childForFieldName('function')
    if (f?.type === 'generic_function') f = f.childForFieldName('function')
    if (!f) return
    if (f.type === 'field_expression') {
      const name = f.childForFieldName('field')?.text
      if (name && /^[A-Za-z_]\w*$/.test(name)) this.pushCall(st, line(f.childForFieldName('field') ?? n), inClosure, null, name, st.bindings ? receiverOf(f.childForFieldName('value'), st.bindings) : null)
    } else if ((f.type === 'identifier' || f.type === 'scoped_identifier') && !f.text.startsWith('<')) {
      this.pushCall(st, line(n), inClosure, exprPath(f.text), null)
    }
  }

  private pushCall(st: CallState, at: number, inClosure: boolean, path: string[] | null, method: string | null, recv: CallRef['recv'] = null): void {
    if (method === 'unwrap' || method === 'expect') st.panic = true
    const c = st.ctx
    this.calls.push({ from: st.from, module: c.module, impl: c.impl, generics: c.generics, path, method, inClosure, ...(recv ? { recv } : {}), file: c.file, line: at })
  }

  /** A macro body is not parsed as code: read `name(`, `a::name(` and `.name(` out of its tokens. */
  private tokens(tt: Node, st: CallState, inClosure: boolean): void {
    const ch = tt.children
    ch.forEach((c, i) => {
      if (c.type === 'token_tree') return this.tokens(c, st, inClosure)
      if (c.type === '?') st.panic = true
      const next = ch[i + 1]
      if (c.type !== 'identifier' || next?.type !== 'token_tree' || !next.text.startsWith('(')) return
      const segs = [c.text]
      let j = i
      while (ch[j - 1]?.type === '::' && PATH_HEADS.has(ch[j - 2]?.type ?? '')) {
        segs.unshift(ch[j - 2].text)
        j -= 2
      }
      if (ch[j - 1]?.type === '.') this.pushCall(st, line(c), inClosure, null, c.text)
      else this.pushCall(st, line(c), inClosure, segs, null)
    })
  }
}

/** const X: T, 	ype X: the associated consts and types of a trait or impl body. */
function assocItems(kids: readonly Node[]): ConstFact[] {
  const out: ConstFact[] = []
  for (const c of kids) {
    const name = c.childForFieldName('name')?.text
    if (!name) continue
    const t = c.childForFieldName('type') ?? c.childForFieldName('default_type')
    const type = t ? squash(t) : ''
    if (c.type === 'const_item') out.push({ name, form: 'assoc const', type, line: line(c) })
    else if (c.type === 'type_item' || c.type === 'associated_type') out.push({ name, form: 'assoc type', type, line: line(c) })
  }
  return out
}

/** Syntax errors outside macro bodies. */
function syntaxErrors(root: Node): Node[] {
  const found: Node[] = []
  const walk = (n: Node) => {
    if ((!n.hasError && !n.isMissing) || MACRO_BODIES.has(n.type)) return
    if (n.type === 'ERROR' || n.isMissing) found.push(n) // its children are the same error
    else for (const c of n.children) walk(c)
  }
  walk(root)
  return found
}

/** An item with a syntax error inside is dropped. An inline module is not: its own items are checked one by one. */
function isBroken(item: Node, errors: readonly ErrorSpan[]): boolean {
  if (item.type === 'mod_item' && item.childForFieldName('body')) return false
  return errors.some((e) => e.from >= item.startIndex && e.from <= item.endIndex)
}

/** `&Foo<T>` is an impl for Foo. */
function peelRef(n: Node): Node {
  let cur = n
  while (cur.type === 'reference_type' || cur.type === 'pointer_type') cur = cur.childForFieldName('type') ?? cur.namedChildren[cur.namedChildren.length - 1] ?? cur
  return cur
}

function implSegment(item: Node): string {
  const target = item.childForFieldName('type')
  const trait = item.childForFieldName('trait')
  return implName(target ? target.text : '?', trait ? trait.text : null)
}

export function lineCount(text: string): number {
  const n = text.split('\n').length
  return text.endsWith('\n') && n > 1 ? n - 1 : n
}

/** The string of `#[path = "x"]`, or null. Raw strings are not read. */
function pathAttr(attrs: readonly string[]): string | null {
  for (const a of attrs) {
    const m = /^path="(.*)"$/.exec(a)
    if (m) return m[1].replace(/\\/g, '/')
  }
  return null
}

/** Folds `.` and `..`; returns '' for a path that leaves the package root (never a key of the file map). */
function normalize(p: string): string {
  const out: string[] = []
  for (const s of p.split('/')) {
    if (s === '..') {
      if (out.pop() === undefined) return ''
    } else if (s && s !== '.') out.push(s)
  }
  return out.join('/')
}

function dirname(p: string): string {
  const i = p.lastIndexOf('/')
  return i < 0 ? '' : p.slice(0, i)
}

function join(...parts: string[]): string {
  return parts.filter((p) => p).join('/')
}
