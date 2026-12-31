// Flattens a rustdoc JSON file (format 62) into the same plain items we get from our FactList.
import type { Item, ItemKind } from './items'

interface RdSpan { filename: string; begin: [number, number]; end: [number, number] }
type RdVisibility = 'public' | 'default' | 'crate' | { restricted: { parent: number; path: string } }
interface RdItem {
  id: number
  name: string | null
  span: RdSpan | null
  visibility: RdVisibility
  attrs: unknown[]
  // The shape is the compiler's and changes with format_version, so it is read by key.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  inner: Record<string, any>
}
export interface RdDoc { root: number; index: Record<string, RdItem>; format_version: number }

const norm = (file: string, sub: string): string => {
  const f = file.replace(/\\/g, '/')
  return sub && sub !== '.' && f.startsWith(`${sub}/`) ? f.slice(sub.length + 1) : f
}

/** Our vocabulary: pub, pub(crate), pub(super), pub(in path), private. `default` (inherited) stays `default`. */
function visibilityOf(v: RdVisibility, modId: number, parentOf: Map<number, number>, rootId: number): string {
  if (v === 'public') return 'pub'
  // In the root module, private and pub(crate) are the same set of places; the JSON cannot tell them apart.
  // Restricted to the root is pub(crate), and also pub(super) one level down: the JSON cannot tell them apart.
  if (v === 'crate') return modId === rootId ? 'private~crate' : parentOf.get(modId) === rootId ? 'crate~super' : 'pub(crate)'
  if (v === 'default') return 'default'
  const p = v.restricted.parent
  if (p === modId) return 'private'
  return parentOf.get(modId) === p ? 'pub(super)' : 'pub(in path)'
}

/** Walks the module tree from the root. Items outside the crate's own files (macros from other crates) are dropped. */
export function flattenRustdoc(doc: RdDoc, sub = '.', rootName?: string): Item[] {
  const out: Item[] = []
  const get = (id: number): RdItem | undefined => doc.index[String(id)]
  const parentOf = new Map<number, number>()
  const moduleOf = new Map<number, number>() // item id to the module that holds it
  const spanOf = (it: RdItem): { file: string; line: number; end: number } | null => {
    if (!it.span || /^(\.\.|[A-Za-z]:|\/)/.test(it.span.filename.replace(/\\/g, '/'))) return null
    return { file: norm(it.span.filename, sub), line: it.span.begin[0], end: it.span.end[0] }
  }
  const push = (it: RdItem, kind: ItemKind, key: string, name: string, modId: number, extra: Partial<Item> = {}): void => {
    const s = spanOf(it)
    if (!s) return
    const derived = it.attrs.some((a) => JSON.stringify(a).includes('automatically_derived'))
    out.push({ kind, key, name, file: s.file, line: s.line, endLine: s.end, vis: visibilityOf(it.visibility, modId, parentOf, doc.root), derived, ...extra })
  }
  const walkModule = (id: number, path: string): void => {
    const mod = get(id)
    if (!mod) return
    for (const cid of mod.inner.module.items as number[]) {
      const it = get(cid)
      if (!it) continue
      const type = Object.keys(it.inner)[0]
      const name = it.name ?? ''
      const here = `${path}::${name}`
      moduleOf.set(cid, id)
      if (type === 'module') { parentOf.set(cid, id); const ms = spanOf(it); if (ms) modules.push({ id: cid, file: ms.file, begin: ms.line, end: ms.end }); push(it, 'module', here, name, id); walkModule(cid, here) }
      else if (type === 'struct' || type === 'union') push(it, 'struct', here, name, id)
      else if (type === 'enum') push(it, 'enum', here, name, id)
      else if (type === 'trait') { push(it, 'trait', here, name, id); walkContainer(it.inner.trait.items, id, true, false) }
      // Impls are not listed in a module; they are collected below.
      else if (type === 'function') push(it, 'function', here, name, id)
      else if (type === 'constant' || type === 'static' || type === 'type_alias') push(it, 'const', here, name, id, { form: type === 'type_alias' ? 'type' : type === 'constant' ? 'const' : 'static' })
    }
  }
  // Associated items. Trait declarations are not nodes in our model, so only their consts are compared.
  const walkContainer = (items: number[], modId: number, inTrait: boolean, inTraitImpl: boolean): void => {
    for (const mid of items) {
      const m = get(mid)
      if (!m) continue
      const type = Object.keys(m.inner)[0]
      const name = m.name ?? ''
      if (type === 'function' && !inTrait) push(m, 'method', '', name, modId, { trait: inTraitImpl })
      else if (type === 'assoc_const' || type === 'assoc_type') push(m, 'const', '', name, modId, { form: type === 'assoc_const' ? 'assoc const' : 'assoc type', trait: inTraitImpl || inTrait })
    }
  }
  const modules: { id: number; file: string; begin: number; end: number }[] = []
  const root = get(doc.root)
  if (!root) return out
  // A binary is named `rg` by rustdoc and `ripgrep` by the package: paths start with the name the caller gives.
  const top = rootName ?? root.name ?? 'crate'
  push(root, 'module', top, top, doc.root)
  walkModule(doc.root, top)
  const rs = spanOf(root)
  if (rs) modules.push({ id: doc.root, file: rs.file, begin: rs.line, end: rs.end })
  // The module of an impl: its type's module when that is in the same file (rustdoc gives an inline module only its
  // header lines, so lines cannot say), else the module of the file.
  for (const it of Object.values(doc.index)) {
    const im = it.inner.impl
    const s = im && spanOf(it)
    if (!im || !s || im.is_synthetic || im.blanket_impl) continue
    const inside = modules.filter((m) => m.file === s.file && m.begin <= s.line && s.line <= m.end).sort((a, b) => a.end - a.begin - (b.end - b.begin))
    const typeMod = modules.find((m) => m.id === moduleOf.get(im.for?.resolved_path?.id))
    const fileMod = modules.find((m) => m.file === s.file && m.begin === 1)
    const modId = (typeMod && typeMod.file === s.file ? typeMod.id : undefined) ?? fileMod?.id ?? inside[0]?.id ?? doc.root
    push(it, 'impl', '', '', modId, { trait: !!im.trait })
    walkContainer(im.items, modId, false, !!im.trait)
  }
  return out
}
