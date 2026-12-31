// Pure comparison of two item lists: rustdoc (the compiler's view) and ours (the parser's view).
import type { FactList } from '../../src/facts/types'

export type ItemKind = 'module' | 'struct' | 'enum' | 'trait' | 'function' | 'method' | 'impl' | 'const'
export const ITEM_KINDS: readonly ItemKind[] = ['module', 'struct', 'enum', 'trait', 'function', 'method', 'impl', 'const']

export interface Item {
  readonly kind: ItemKind
  /** Canonical path (`crate::mod::Name`); empty for impls, methods and associated consts, which match by place. */
  readonly key: string
  readonly name: string
  readonly file: string
  readonly line: number
  readonly endLine?: number
  readonly vis: string
  readonly derived?: boolean // rustdoc: written by #[derive]
  readonly trait?: boolean // inside a trait impl or trait: visibility is inherited
  readonly form?: string // const kind: const, static, type, assoc const, assoc type
  readonly attrs?: readonly string[] // ours
  readonly isTest?: boolean // ours
  readonly parent?: string | null // ours: id of the node holding it
  readonly target?: string // ours: impl target type text
  readonly id?: string // ours: node id (modules, types, functions), for items that are nodes
}

/** Our FactList as plain items. Consts and type aliases come from the `consts` facts of modules, traits and impls. */
export function itemsOfFactList(list: FactList): Item[] {
  const out: Item[] = []
  for (const n of list.nodes) {
    const common = { id: n.id, file: n.file, line: n.lines[0], endLine: n.lines[1], vis: n.visibility, attrs: n.attrs, isTest: n.isTest, parent: n.parent }
    const kind = n.kind === 'package' ? 'module' : n.kind
    if (n.kind === 'package' || (ITEM_KINDS as readonly string[]).includes(kind)) {
      const byPlace = kind === 'impl' || kind === 'method'
      out.push({ ...common, kind: kind as ItemKind, key: byPlace ? '' : n.id, name: byPlace ? (kind === 'method' ? n.name : '') : n.name, trait: kind === 'method' ? n.parent?.includes(' as ') : undefined, target: n.data.target })
    }
    for (const c of n.data.consts ?? []) {
      const assoc = c.form.startsWith('assoc')
      out.push({ ...common, id: undefined, parent: n.id, kind: 'const', key: assoc ? '' : `${n.id}::${c.name}`, name: c.name, line: c.line, endLine: c.line, form: c.form, trait: assoc && n.kind === 'impl' ? n.id.includes(' as ') : undefined })
    }
  }
  return out
}

export interface Pair { readonly r: Item; readonly o: Item }
export interface Matched { readonly both: Pair[]; readonly rOnly: Item[]; readonly oOnly: Item[] }

const TOLERANCE = 3

/** Pairs by kind and path first; what is left pairs by kind, file, name and nearest line. */
export function matchItems(rustdoc: readonly Item[], ours: readonly Item[]): Matched {
  const both: Pair[] = []
  const oTaken = new Set<Item>()
  const rLeft: Item[] = []
  const byKey = new Map<string, Item[]>()
  for (const o of ours) if (o.key) byKey.set(`${o.kind}|${o.key}`, [...(byKey.get(`${o.kind}|${o.key}`) ?? []), o])
  for (const r of rustdoc) {
    const list = r.key ? byKey.get(`${r.kind}|${r.key}`) : undefined
    const o = list?.find((x) => !oTaken.has(x))
    if (o) { both.push({ r, o }); oTaken.add(o) } else rLeft.push(r)
  }
  const oLeft = ours.filter((o) => !oTaken.has(o))
  const rOnly: Item[] = []
  // Our lines start at the doc comment or attribute, rustdoc's at the keyword, so the last lines pair them.
  const endOf = (i: Item): number => (i.kind === 'const' ? i.line : i.endLine ?? i.line)
  for (const r of rLeft) {
    let best: Item | undefined
    for (const o of oLeft) {
      if (oTaken.has(o) || o.kind !== r.kind || o.file !== r.file || o.name !== r.name) continue
      if (Math.abs(endOf(o) - endOf(r)) > 1 || r.line < o.line - TOLERANCE) continue
      if (!best || Math.abs(endOf(o) - endOf(r)) < Math.abs(endOf(best) - endOf(r))) best = o
    }
    if (best) { both.push({ r, o: best }); oTaken.add(best) } else rOnly.push(r)
  }
  return { both, rOnly, oOnly: oLeft.filter((o) => !oTaken.has(o)) }
}

export type Reason = 'cfg/feature' | 'macro-expanded' | 'test code' | 'inside fn body' | 'rustdoc omits' | 'real parser defect'
// `inside fn body`: by design, nested items are not nodes (code-model.md). `rustdoc omits`: impls on `dyn` types.
export const REASONS: readonly Reason[] = ['cfg/feature', 'macro-expanded', 'test code', 'inside fn body', 'rustdoc omits', 'real parser defect']

/** Source lines of a file (1-based through `lines[n - 1]`), or undefined. */
export type Source = (file: string) => string[] | undefined

const KEYWORD: Record<ItemKind, string> = {
  module: 'mod', struct: '(?:struct|union)', enum: 'enum', trait: 'trait', function: 'fn', method: 'fn', impl: 'impl', const: '(?:const|static|type)',
}

const indentOf = (line: string): number => /^\s*/.exec(line)![0].length

/**
 * The macro block an item sits in, e.g. tokio's `cfg_net! { ... }`: walks up through enclosing blocks, by indentation,
 * until one opens with `name! {`.
 */
export function enclosingMacro(file: string, line: number, source: Source): string | null {
  const lines = source(file)
  if (!lines) return null
  let indent = indentOf(lines[line - 1] ?? '')
  for (let i = line - 2; i >= 0 && indent > 0; i--) {
    const text = lines[i]
    if (text.trim() === '' || indentOf(text) >= indent) continue
    const m = /^\s*(?:pub\s+)?([a-z_]\w*)!\s*[{([]/.exec(text)
    if (m) return m[1]
    indent = indentOf(text)
  }
  const top = /^(?:pub\s+)?([a-z_]\w*)!\s*[{([]/.exec(lines[line - 1] ?? '') // the item is the invocation itself
  return top ? top[1] : null
}

const hasCfg = (attrs: readonly string[] | undefined): boolean => (attrs ?? []).some((a) => /cfg\s*\(/.test(a) && !/cfg\s*\(\s*test\s*\)/.test(a))

/** `#[cfg(...)]` written on the lines just above an item (our consts carry no attributes). */
function cfgAbove(file: string, line: number, source: Source): boolean {
  const lines = source(file)
  for (let i = line - 2; lines && i >= 0 && /^\s*(#\[|\/\/)/.test(lines[i]); i--) if (/#\[cfg\s*\(/.test(lines[i]) && !/cfg\s*\(\s*test\s*\)/.test(lines[i])) return true
  return false
}

export interface Context {
  readonly source: Source
  /** True when the position is inside the body of a function or method node of ours. */
  readonly insideFn: (file: string, line: number) => boolean
}

/** Why rustdoc has an item we lack. The text at its span tells whether a macro wrote it. */
export function classifyRustdocOnly(r: Item, ctx: Context): Reason {
  if (r.derived) return 'macro-expanded'
  const lines = ctx.source(r.file)
  if (!lines) return 'real parser defect' // a file we never read
  // The span of a macro-written item is the invocation, or an item inside a macro's argument tokens (which we skip).
  if (enclosingMacro(r.file, r.line, ctx.source)) return 'macro-expanded'
  if (ctx.insideFn(r.file, r.line)) return 'inside fn body'
  const text = lines.slice(r.line - 1, Math.max(r.line, r.endLine ?? r.line)).slice(0, 8).join('\n')
  const name = r.name ? `\\s+(?:r#)?${r.name.replace(/\W/g, '.')}\\b` : ''
  // Written in the source as a plain item: the parser should have read it.
  return new RegExp(`\\b${KEYWORD[r.kind]}\\b${name}`).test(text) ? 'real parser defect' : 'macro-expanded'
}

/** Where a module was declared: its own file starts at line 1, so look for `mod name` in the parent's file. */
function declSite(o: Item, parent: Item | undefined, source: Source): { file: string; line: number } {
  if (o.kind !== 'module' || o.line !== 1 || !parent) return o
  const at = source(parent.file)?.findIndex((l) => new RegExp(`\\bmod\\s+${o.name}\\b`).test(l)) ?? -1
  return at >= 0 ? { file: parent.file, line: at + 1 } : o
}

/**
 * Why we have an item rustdoc lacks. `ancestors` run from the parent up, so a parent's `cfg` counts, and so does the
 * parent being missing itself (`inherited`: the caller passes that parent's reason).
 */
export function classifyOursOnly(o: Item, ancestors: readonly Item[], ctx: Context, inherited?: Reason): Reason {
  if (o.isTest) return 'test code'
  if (hasCfg(o.attrs) || ancestors.some((a) => hasCfg(a.attrs)) || (o.kind === 'const' && cfgAbove(o.file, o.line, ctx.source))) return 'cfg/feature'
  if (inherited) return inherited
  if (o.kind === 'impl' && /\bdyn\b|\s\+\s/.test(o.target ?? '')) return 'rustdoc omits'
  const site = declSite(o, ancestors[0], ctx.source)
  const macro = enclosingMacro(site.file, site.line, ctx.source)
  if (macro) return macro.startsWith('cfg_') ? 'cfg/feature' : 'macro-expanded'
  return 'real parser defect'
}

/** Visibility of a pair, or null when it is not comparable (inherited from a trait). */
export function visibilityDisagrees(p: Pair): boolean {
  // A const fact carries no visibility of its own, only its owner's.
  if (p.o.kind === 'const' || p.o.kind === 'impl' || p.o.trait || p.r.trait || p.r.vis === 'default' && p.o.vis === 'pub') return false
  if (p.r.vis === 'crate~super') return !['pub(crate)', 'pub(super)', 'pub(in path)'].includes(p.o.vis)
  if (p.r.vis === 'private~crate') return p.o.vis !== 'private' && p.o.vis !== 'pub(crate)'
  if (p.r.vis === 'default') return p.o.vis !== 'private' // rustdoc marks a private associated item `default`
  return p.r.vis !== p.o.vis
}