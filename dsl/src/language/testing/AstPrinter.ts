import type { Attr, ComponentItem, DiagramStmt, EntryDecl, File, Item, Name, Ref, ResourceBody, Str, TypeExpr } from '../Ast'
// Test support: prints an AST as canonical DSL text, so `parse(print(ast))` can be checked against `ast`.
const q = (s: Str): string => `"${s.value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`
const names = (list: readonly Name[]): string => list.map((n) => n.value).join(', ')
const type = (t: TypeExpr): string => `${t.names.map((n) => n.value).join(' | ')}${t.nullable ? '?' : ''}`
const optionalType = (t: TypeExpr | null): string => (t ? ` : ${type(t)}` : '')
const ref = (r: Ref): string => `${r.self ? 'self.' : ''}${r.parts.map((p) => p.value).join('.')}`
function attr(a: Attr): string {
  switch (a.tag) {
    case 'text':
      return `${a.key} ${q(a.value)}`
    case 'type':
      return `: ${a.name.value}`
    case 'contains':
      return `contains ${names(a.names)}`
    case 'preview':
      return 'preview'
    case 'tests':
      return ('tests ' + q(a.file) + ' { ' + a.tests.map((x) => q(x.title) + (x.note ? ' note ' + q(x.note) : '')).join(', ') + ' }')
    case 'annotation':
      return `${a.kind} ${q(a.text)}${a.done ? ' done' : ''}`
  }
}
function stmt(s: DiagramStmt): string {
  switch (s.tag) {
    case 'use':
      return `use ${s.resource.value}${s.alias ? ` as ${s.alias.value}` : ''}`
    case 'shape':
      return `${s.kind} ${s.id.value}${s.label ? ` ${q(s.label)}` : ''}`
    case 'frame':
      return `frame ${s.id.value}${s.label ? ` ${q(s.label)}` : ''} contains ${s.members.map(ref).join(', ')}`
    case 'on':
      return `on ${ref(s.target)} ${attr(s.annotation)}`
    case 'link':
      return `${ref(s.source)} -> ${ref(s.target)}${s.label ? ` ${q(s.label)}` : ''}`
  }
}
const diagramBody = (body: readonly DiagramStmt[]): string => body.map((s) => `  ${stmt(s)}\n`).join('')
function componentItem(i: ComponentItem): string {
  switch (i.tag) {
    case 'port':
      return `${i.direction} ${i.name.value}${optionalType(i.type)}${i.optional ? ' optional' : ''}${i.multiple ? ' multiple' : ''}${i.validate ? ` validate ${q(i.validate)}` : ''}`
    case 'listing':
      return `${i.kind} ${names(i.names)}`
    case 'var':
      return `var ${i.name.value}${optionalType(i.type)}${i.format ? ` format ${q(i.format)}` : ''}`
    case 'inside':
      return `inside {\n${diagramBody(i.body)}  }`
    default:
      return attr(i)
  }
}
function entry(e: EntryDecl): string {
  return [
    `entry ${q(e.key)}${optionalType(e.type)}`,
    e.default ? `= ${q(e.default)}` : '',
    e.options ? `options [${e.options.map(q).join(', ')}]` : '',
    e.section ? `section ${q(e.section)}` : '',
    e.note ? `note ${q(e.note)}` : '',
    e.defines ? `defines ${e.defines.value}` : '',
  ]
    .filter(Boolean)
    .join(' ')
}
const body = (b: ResourceBody | null): string => {
  if (!b) return ''
  const lines = b.kind === 'component' ? b.items.map(componentItem) : b.entries.map(entry)
  return ` {\n${lines.map((l) => `  ${l}\n`).join('')}}`
}
function item(i: Item): string {
  switch (i.tag) {
    case 'type': {
      const shape = i.shape
      if (shape.kind === 'enum') return `type ${i.name.value} enum { ${names(shape.values)} }`
      if (shape.kind === 'struct') return `type ${i.name.value} struct { ${shape.fields.map((f) => `${f.name.value}: ${type(f.type)}`).join(', ')} }`
      return `type ${i.name.value}`
    }
    case 'catalog':
      return `${i.kind} ${i.name.value}${i.note ? ` note ${q(i.note)}` : ''}`
    case 'resource':
      return [`${i.kind} ${i.id.value}`, i.label ? q(i.label) : '', ...i.attrs.map(attr)].filter(Boolean).join(' ') + body(i.body)
    case 'testsOf':
      return 'tests ' + i.resource.value + ' ' + attr(i.block).slice('tests '.length)
    case 'diagram':
      return `diagram ${i.e2e ? q(i.name) : i.name.value}${i.e2e ? ' e2e' + (i.e2e.file ? ' file ' + q(i.e2e.file) : '') : ''} {\n${diagramBody(i.body)}}`
  }
}
export function printFile(file: File): string {
  const head = file.project ? [`project ${q(file.project.name)}${file.project.description ? ` description ${q(file.project.description)}` : ''}`] : []
  return [...head, ...file.items.map(item)].join('\n') + '\n'
}
