// Prints a FactList as code DSL text (dsl/docs/code-dsl-design.md section 1). Pure and deterministic.
//
// Grammar-conformance note: places where the design doc was unclear, and what this printer does.
//  1. Strings: only the escapes the Lexer reads (\" \\ \n). Other characters, tabs and \r included, are written raw.
//  2. Names (nodes, fields, params, variants, consts, externals): a bare word when it is a plain identifier and not a
//     keyword of the grammar, else a quoted string. The doc allows NAME|STRING only for nodes; others get the same rule.
//  3. Visibility: `pub`, `pub(crate)`, `pub(super)` as in the doc; `pub(in path)` prints as `pub(in "path")`. The
//     Lexer has no `(` token yet, so the front end must add `pub(crate)`-style forms. Private prints nothing.
//  4. Fact order is fixed: edition, lang, vis, async, unsafe, file, lines, test, panics, self, params, ->, attr, doc.
//  5. `( ... )` prints for every function and method, `()` when empty. It is left out for other kinds.
//  6. `self` prints for methods whose selfForm is not 'none'; the string is the self form text.
//  7. impl: `impl "TARGET" for "TRAIT"`; node.name is the target. The reader rebuilds the id from both.
//  8. variant fields print as `variant NAME { field x : "T" }`; a variant with no fields has no braces.
//  9. consts print as `const|static|type NAME : "type" line N`; `line` is left out when 0 (the default).
// 10. Trait signatures print as `signature NAME (params) -> "T"`; `(params)` and `->` are left out when empty or null.
//     A link prints `count N` only when set. Problems print after the links as `problem "msg" at "file" : N`.
//     `edition` and `lang` print on the root only, the one place the grammar reads them.
// 11. Braces: printed when the kind has an inside (profile hasInside) or the node has members (fields, variants,
//     consts). An empty inside prints `{}`. A kind with neither prints no braces.
// 12. Link kinds map to LKIND words: `uses type` -> `uses`, `returns error` -> `returns-error`; others print as is.
// 13. `at "file":line` prints always, since a FactLink always has file and line.
// 14. Externals print as `external NAME` after all nodes, sorted by name; a link refers to them by id (the name).
// 15. Root prints as `crate` through the profile label. Root and externals are the only nodes with no parent.
// 16. `lines` prints as `lines A-B` with no spaces around `-`, as in the example.

import { rustProfile } from '../facts/rustProfile'
import { validateFactList } from '../facts/validateFactList'
import type { FactLink, FactList, FactNode, Field, LanguageProfile, Problem } from '../facts/types'

const KEYWORDS = new Set([
  'crate', 'module', 'struct', 'enum', 'trait', 'impl', 'function', 'method', 'field', 'variant', 'const', 'external', 'link',
  'pub', 'async', 'unsafe', 'test', 'panics', 'edition', 'lang', 'file', 'lines', 'doc', 'attr', 'self', 'at',
  'imports', 'uses', 'implements', 'calls', 'returns-error', 'uses-type', 'proven', 'approximate',
  'static', 'type', 'signature', 'problem', 'for', 'count', 'line',
])

const LINK_WORDS: Readonly<Record<string, string>> = { 'uses type': 'uses', 'returns error': 'returns-error' }

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

const str = (s: string): string => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`
const name = (s: string): string => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(s) && !KEYWORDS.has(s) ? s : str(s))
const param = (f: Field): string => `${name(f.name)} : ${str(f.type)}`

function visibility(n: FactNode): string | null {
  if (n.visibility === 'private') return null
  const m = /^pub\(in (.*)\)$/.exec(n.visibility)
  return m ? `pub(in ${str(m[1])})` : n.visibility
}

const params = (ps: readonly Field[]): string => `(${ps.map(param).join(', ')})`

function facts(n: FactNode, parentFile: string, profile: LanguageProfile): string[] {
  const d = n.data
  const out: string[] = []
  if (n.kind === profile.rootKind) {
    if (d.edition !== undefined) out.push('edition', str(d.edition))
    if (d.language !== undefined) out.push('lang', name(d.language))
  }
  const vis = visibility(n)
  if (vis) out.push(vis)
  if (d.isAsync) out.push('async')
  if (d.isUnsafe) out.push('unsafe')
  // A node reads its parent's file when it writes none, so an empty file under a parent with one must be written.
  if (n.file !== '' || parentFile !== '') out.push('file', str(n.file))
  if (n.kind === 'impl' && d.trait) out.push('for', str(d.trait))
  if (n.kind !== profile.externalKind) out.push(`lines ${n.lines[0]}-${n.lines[1]}`)
  if (n.isTest) out.push('test')
  if (d.mayPanic) out.push('panics')
  if (d.selfForm !== undefined && d.selfForm !== 'none') out.push('self', str(d.selfForm))
  if (n.kind === 'function' || n.kind === 'method') out.push(params(d.params ?? []))
  if (d.returns != null) out.push('->', str(d.returns))
  for (const a of n.attrs) out.push('attr', str(a))
  if (n.doc !== null) out.push('doc', str(n.doc))
  return out
}

function members(n: FactNode): string[] {
  const d = n.data
  return [
    ...(d.fields ?? []).map((f) => `field ${name(f.name)} : ${str(f.type)}`),
    ...(d.variants ?? []).map((v) => `variant ${name(v.name)}${v.fields.length ? ` { ${v.fields.map((f) => `field ${name(f.name)} : ${str(f.type)}`).join(' ')} }` : ''}`),
    ...(d.consts ?? []).map((c) => `${c.form.replace('assoc ', '')} ${name(c.name)} : ${str(c.type)}${c.line ? ` line ${c.line}` : ''}`),
    ...(d.foreign ?? []).map((s) => `foreign ${name(s.name)}${s.params.length ? ` ${params(s.params)}` : ''}${s.returns != null ? ` -> ${str(s.returns)}` : ''}`),
    ...(d.signatures ?? []).map((s) => `signature ${name(s.name)}${s.params.length ? ` ${params(s.params)}` : ''}${s.returns != null ? ` -> ${str(s.returns)}` : ''}`),
  ]
}

function printNode(n: FactNode, parentFile: string, kids: Map<string, FactNode[]>, profile: LanguageProfile, depth: number, out: string[]): void {
  const pad = '  '.repeat(depth)
  const head = [profile.kinds[n.kind].label, n.kind === 'impl' ? str(n.name) : name(n.name), ...facts(n, parentFile, profile)].join(' ')
  const own = members(n)
  const children = kids.get(n.id) ?? []
  if (!profile.kinds[n.kind].hasInside && own.length === 0 && children.length === 0) {
    out.push(pad + head)
    return
  }
  if (own.length === 0 && children.length === 0) {
    out.push(`${pad}${head} {}`)
    return
  }
  out.push(`${pad}${head} {`)
  for (const m of own) out.push(`${pad}  ${m}`)
  for (const c of children) printNode(c, n.file, kids, profile, depth + 1, out)
  out.push(`${pad}}`)
}

function bySource(a: FactNode, b: FactNode): number {
  return cmp(a.file, b.file) || a.lines[0] - b.lines[0] || a.lines[1] - b.lines[1] || cmp(a.kind, b.kind) || cmp(a.id, b.id)
}

function printLink(l: FactLink): string {
  const kind = LINK_WORDS[l.kind] ?? l.kind
  return `link ${str(l.from)} -> ${str(l.to)} ${kind} ${l.certainty} at ${str(l.file)}:${l.line}${l.count === undefined ? '' : ` count ${l.count}`}`
}

function printProblem(p: Problem): string {
  const at = p.file === '' && p.line === null ? '' : ` at ${str(p.file)}${p.line === null ? '' : ` : ${p.line}`}`
  return `problem ${str(p.message)}${at}`
}

function byLink(a: FactLink, b: FactLink): number {
  return cmp(a.from, b.from) || cmp(a.to, b.to) || cmp(a.kind, b.kind) || cmp(a.file, b.file) || a.line - b.line || cmp(a.certainty, b.certainty)
}

/** Throws when the list fails validateFactList. Prints every node and link; hiding is not done here. */
export function printFactList(list: FactList, profile: LanguageProfile = rustProfile): string {
  const errors = validateFactList(list, profile)
  if (errors.length > 0) throw new Error(`Cannot print an invalid fact list:\n- ${errors.join('\n- ')}`)
  const sorted = [...list.nodes].sort(bySource)
  const kids = new Map<string, FactNode[]>()
  for (const n of sorted) if (n.parent !== null) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n])
  const lines: string[] = []
  const root = sorted.find((n) => n.id === list.root)
  if (root) printNode(root, '', kids, profile, 0, lines)
  const externals = sorted.filter((n) => n.kind === profile.externalKind).sort((a, b) => cmp(a.name, b.name) || cmp(a.id, b.id))
  for (const e of externals) lines.push(`external ${name(e.name)}`)
  for (const l of [...list.links].sort(byLink)) lines.push(printLink(l))
  for (const p of list.problems) lines.push(printProblem(p))
  return lines.join('\n') + '\n'
}
