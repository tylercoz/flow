import type { Field, FactLink, FactList, FactNode } from '../facts/types'

export interface InfoRow { readonly label: string; readonly lines: readonly string[] }

const NONE = ['none']
const fields = (fs: readonly Field[] | undefined) => (fs && fs.length > 0 ? fs.map((f) => `${f.name}: ${f.type}`) : NONE)
const text = (s: string | null | undefined) => (s ? [s] : NONE)
const flag = (b: boolean | undefined) => [b ? 'yes' : 'no']

function linkLine(l: FactLink, otherName: string, arrow: string): string {
  const count = (l.count ?? 1) > 1 ? ` x${l.count}` : ''
  const where = l.file ? ` (${l.file}:${l.line})` : ''
  return `${arrow} ${otherName}: ${l.kind}${count}, ${l.certainty}${where}`
}

/** Every fact of one node, in a fixed order, 'none' where empty. The same rows for every kind. */
export function infoRows(list: FactList, node: FactNode): InfoRow[] {
  const name = (id: string) => list.nodes.find((n) => n.id === id)?.name ?? id
  const d = node.data
  const out = list.links.filter((l) => l.from === node.id).map((l) => linkLine(l, name(l.to), '->'))
  const inn = list.links.filter((l) => l.to === node.id).map((l) => linkLine(l, name(l.from), '<-'))
  return [
    { label: 'Kind', lines: [node.kind] },
    { label: 'Name', lines: [node.name] },
    { label: 'Id', lines: [node.id] },
    { label: 'File', lines: text(node.file) },
    { label: 'Lines', lines: [`${node.lines[0]}-${node.lines[1]}`] },
    { label: 'Visibility', lines: [node.visibility] },
    { label: 'Test', lines: flag(node.isTest) },
    { label: 'Attrs', lines: node.attrs.length > 0 ? node.attrs : NONE },
    { label: 'Doc', lines: text(node.doc) },
    { label: 'Params', lines: fields(d.params) },
    { label: 'Returns', lines: text(d.returns) },
    { label: 'Async', lines: flag(d.isAsync) },
    { label: 'Unsafe', lines: flag(d.isUnsafe) },
    { label: 'Self', lines: text(d.selfForm === 'none' ? null : d.selfForm) },
    { label: 'May panic', lines: flag(d.mayPanic) },
    { label: 'Nested items', lines: d.nestedItems ? [`${d.nestedItems} items inside the body are not shown`] : NONE },
    { label: 'Macro rules', lines: d.macroRules ? [`${d.macroRules} macro_rules! items`] : NONE },
    { label: 'Fields', lines: fields(d.fields) },
    { label: 'Variants', lines: d.variants && d.variants.length > 0 ? d.variants.map((v) => (v.fields.length > 0 ? `${v.name}(${v.fields.map((f) => `${f.name}: ${f.type}`).join(', ')})` : v.name)) : NONE },
    { label: 'Trait methods', lines: d.signatures && d.signatures.length > 0 ? d.signatures.map((s) => `${s.name}(${s.params.map((p) => `${p.name}: ${p.type}`).join(', ')})${s.returns ? ` -> ${s.returns}` : ''}`) : NONE },
    { label: 'Consts', lines: d.consts && d.consts.length > 0 ? d.consts.map((c) => `${c.form} ${c.name}: ${c.type} (line ${c.line})`) : NONE },
    { label: 'Impl target', lines: text(d.target) },
    { label: 'Impl trait', lines: text(d.trait) },
    { label: 'Language', lines: text(d.language) },
    { label: 'Edition', lines: text(d.edition) },
    { label: 'Links out', lines: out.length > 0 ? out : NONE },
    { label: 'Links in', lines: inn.length > 0 ? inn : NONE },
  ]
}
