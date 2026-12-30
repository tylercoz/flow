import { describe, expect, it } from 'vitest'
import guide from '../../docs/flow-dsl-guide.md?raw'
import type { File } from './Ast'
import { RESOURCE_KINDS, ANNOTATION_KINDS, TEXT_ATTRS } from './Ast'
import { compileProject, compileSource } from './compileSource'
import { parseSource } from './testing/parseSource'
// Blocks fenced as ```flow valid or ```flow invalid.
const blocks = [...guide.matchAll(/```flow (valid|invalid)\r?\n([\s\S]*?)```/g)].map((m) => ({ kind: m[1], text: m[2] }))
const valid = blocks.filter((b) => b.kind === 'valid')
const invalid = blocks.filter((b) => b.kind === 'invalid')
// Blocks fenced as ```flow file are the files of one project, so they compile only together.
const projectFiles = [...guide.matchAll(/```flow file\r?\n([\s\S]*?)```/g)].map((m, i) => ({ name: `${i + 1}.flow`, text: m[1] }))
// Every form the grammar has, named the way `formsOf` names the ones a text uses.
const ALL_FORMS = [
  'project',
  'project.description',
  'type',
  'type.enum',
  'type.struct',
  'exception',
  'exception.note',
  'log',
  'env',
  ...RESOURCE_KINDS.map((k) => `resource.${k}`),
  'resource.label',
  'resource.block.component',
  'resource.block.configuration',
  ...TEXT_ATTRS.map((k) => `attr.${k}`),
  'attr.type',
  'attr.contains',
  'attr.preview',
  'attr.tests',
  'tests.note',
  'tests.of',
  ...ANNOTATION_KINDS.map((k) => `annotation.${k}`),
  'annotation.done',
  'port.in',
  'port.out',
  'port.optional',
  'port.multiple',
  'port.validate',
  'listing.throws',
  'listing.logs',
  'listing.env',
  'listing.config',
  'var',
  'var.format',
  'inside',
  'entry',
  'entry.default',
  'entry.options',
  'entry.section',
  'entry.note',
  'entry.defines',
  'typeExpr.union',
  'typeExpr.nullable',
  'diagram',
  'diagram.e2e',
  'use',
  'use.alias',
  'box',
  'diamond',
  'frame',
  'on',
  'link',
  'link.label',
  'link.handle',
  'link.self',
]
function formsOf(file: File, into: Set<string>): void {
  const add = (form: string, when = true): void => void (when && into.add(form))
  const typeExpr = (t: { names: unknown[]; nullable: boolean } | null): void => {
    add('typeExpr.union', !!t && t.names.length > 1)
    add('typeExpr.nullable', !!t?.nullable)
  }
  const attr = (a: File['items'][number] extends infer I ? (I extends { attrs: (infer A)[] } ? A : never) : never): void => {
    if (a.tag === 'text') add(`attr.${a.key}`)
    else if (a.tag === 'tests') {
      add('attr.tests')
      add('tests.note', a.tests.some((t) => !!t.note))
    } else if (a.tag === 'annotation') {
      add(`annotation.${a.kind}`)
      add('annotation.done', a.done)
    } else add(`attr.${a.tag}`)
  }
  const ref = (r: { self: boolean; parts: unknown[] }): void => {
    add('link.self', r.self)
    add('link.handle', r.parts.length > 1 || r.self)
  }
  const stmts = (body: File['items'][number] extends infer I ? (I extends { tag: 'diagram'; body: infer B } ? B : never) : never): void => {
    for (const s of body) {
      if (s.tag === 'use') {
        add('use')
        add('use.alias', !!s.alias)
      } else if (s.tag === 'shape') add(s.kind)
      else if (s.tag === 'frame') add('frame')
      else if (s.tag === 'on') {
        add('on')
        attr(s.annotation)
      } else {
        add('link')
        add('link.label', !!s.label)
        ref(s.source)
        ref(s.target)
      }
    }
  }
  add('project', !!file.project)
  add('project.description', !!file.project?.description)
  for (const item of file.items) {
    if (item.tag === 'type') {
      add('type')
      add(`type.${item.shape.kind}`, item.shape.kind !== 'primitive')
      if (item.shape.kind === 'struct') item.shape.fields.forEach((f) => typeExpr(f.type))
    } else if (item.tag === 'catalog') {
      add(item.kind)
      add('exception.note', !!item.note)
    }
    else if (item.tag === 'testsOf') {
      add('tests.of')
      attr(item.block)
    } else if (item.tag === 'diagram') {
      add('diagram')
      add('diagram.e2e', !!item.e2e)
      stmts(item.body)
    } else {
      add(`resource.${item.kind}`)
      add('resource.label', !!item.label)
      item.attrs.forEach(attr)
      if (item.body?.kind === 'configuration') {
        add('resource.block.configuration')
        for (const e of item.body.entries) {
          add('entry')
          add('entry.default', !!e.default)
          add('entry.options', !!e.options)
          add('entry.section', !!e.section)
          add('entry.note', !!e.note)
          add('entry.defines', !!e.defines)
          typeExpr(e.type)
        }
      }
      if (item.body?.kind === 'component') {
        add('resource.block.component')
        for (const i of item.body.items) {
          if (i.tag === 'port') {
            add(`port.${i.direction}`)
            add('port.optional', i.optional)
            add('port.multiple', i.multiple)
            add('port.validate', !!i.validate)
            typeExpr(i.type)
          } else if (i.tag === 'listing') add(`listing.${i.kind}`)
          else if (i.tag === 'var') {
            add('var')
            add('var.format', !!i.format)
            typeExpr(i.type)
          } else if (i.tag === 'inside') {
            add('inside')
            stmts(i.body)
          } else attr(i)
        }
      }
    }
  }
}
describe('the LLM guide', () => {
  it('has examples of both kinds', () => {
    expect(valid.length).toBeGreaterThan(5)
    expect(invalid.length).toBeGreaterThan(4)
  })
  it.each(valid.map((b, i) => [i + 1, b.text] as const))('valid example %i compiles with no problems', (_, text) => {
    expect(compileSource(text).diagnostics).toEqual([])
  })
  it.each(invalid.map((b, i) => [i + 1, b.text] as const))('invalid example %i reports a problem', (_, text) => {
    expect(compileSource(text).diagnostics.some((d) => d.severity === 'error')).toBe(true)
  })
  it('has a project split into files that compiles only as a whole', () => {
    expect(projectFiles.length).toBeGreaterThan(1)
    expect(compileProject(projectFiles).diagnostics).toEqual([])
    expect(projectFiles.some((f) => compileSource(f.text).diagnostics.length > 0)).toBe(true)
  })
  it('uses every form of the language', () => {
    const used = new Set<string>()
    for (const b of valid) formsOf(parseSource(b.text).file, used)
    expect(ALL_FORMS.filter((f) => !used.has(f))).toEqual([])
  })
  // The complete example is the last block: it must be one text that shows the whole language working together.
  it('ends with a complete example that compiles with every resource kind placed or declared', () => {
    const { workspace } = compileSource(valid[valid.length - 1].text)
    expect(workspace!.resources.all.map((r) => r.kind).sort()).toEqual(expect.arrayContaining(['component', 'user', 'database', 'artifact', 'configuration']))
  })
})
