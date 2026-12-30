import fc from 'fast-check'
import type { SourceRange } from '../diagnostics'
import {
  ANNOTATION_KINDS,
  RESOURCE_KINDS,
  TEXT_ATTRS,
  type AnnotationAttr,
  type Attr,
  type ComponentItem,
  type DiagramStmt,
  type EntryDecl,
  type File,
  type Item,
  type Name,
  type Ref,
  type ResourceDecl,
  type Str,
  type TypeExpr,
} from '../Ast'
// Test support. Ranges are all zero; tests compare ASTs with `stripRanges`.
const ZERO: SourceRange = { line: 0, column: 0, endLine: 0, endColumn: 0 }
// None of these is a keyword, so any statement made of them has one reading.
const nameArb: fc.Arbitrary<Name> = fc.constantFrom('Alpha', 'Beta', 'gamma', 'delta_1', 'Eps', 'Zed9').map((value) => ({ value, range: ZERO }))
const strArb: fc.Arbitrary<Str> = fc
  .string({ unit: fc.constantFrom('a', 'b', ' ', '"', '\\', '\n', '/', '-'), maxLength: 8 })
  .map((value) => ({ value, range: ZERO }))
const some = <T>(a: fc.Arbitrary<T>) => fc.option(a, { nil: null })
const list = <T>(a: fc.Arbitrary<T>, min = 0) => fc.array(a, { minLength: min, maxLength: 3 })
const typeExprArb: fc.Arbitrary<TypeExpr> = fc.record({ names: list(nameArb, 1), nullable: fc.boolean(), range: fc.constant(ZERO) })
const refArb: fc.Arbitrary<Ref> = fc.record({ self: fc.boolean(), parts: list(nameArb, 1), range: fc.constant(ZERO) })
const annotationArb: fc.Arbitrary<AnnotationAttr> = fc.record({
  tag: fc.constant('annotation' as const),
  kind: fc.constantFrom(...ANNOTATION_KINDS),
  text: strArb,
  done: fc.boolean(),
  range: fc.constant(ZERO),
})
// A `: Type` attribute is left to the resource header: after a port or variable it would read as that port's type.
const textAttrArb: fc.Arbitrary<Attr> = fc.record({ tag: fc.constant('text' as const), key: fc.constantFrom(...TEXT_ATTRS), value: strArb, range: fc.constant(ZERO) })
const containsArb: fc.Arbitrary<Attr> = fc.record({ tag: fc.constant('contains' as const), names: list(nameArb, 1), range: fc.constant(ZERO) })
const previewArb: fc.Arbitrary<Attr> = fc.constant({ tag: 'preview' as const, range: ZERO })
const typeAttrArb: fc.Arbitrary<Attr> = fc.record({ tag: fc.constant('type' as const), name: nameArb, range: fc.constant(ZERO) })
const testsArb: fc.Arbitrary<Attr> = fc.record({
  tag: fc.constant('tests' as const),
  file: strArb,
  tests: list(fc.record({ title: strArb, note: some(strArb) })),
  range: fc.constant(ZERO),
})
const testsOfArb: fc.Arbitrary<Item> = fc.record({ tag: fc.constant('testsOf' as const), resource: nameArb, block: testsArb as fc.Arbitrary<Extract<Attr, { tag: 'tests' }>>, range: fc.constant(ZERO) })
const bodyAttrArb: fc.Arbitrary<Attr> = fc.oneof(textAttrArb, containsArb, previewArb, testsArb, annotationArb)
const headerAttrArb: fc.Arbitrary<Attr> = fc.oneof(typeAttrArb, bodyAttrArb)
const stmtArb: fc.Arbitrary<DiagramStmt> = fc.oneof(
  fc.record({ tag: fc.constant('use' as const), resource: nameArb, alias: some(nameArb), range: fc.constant(ZERO) }),
  fc.record({ tag: fc.constant('shape' as const), kind: fc.constantFrom('box' as const, 'diamond' as const), id: nameArb, label: some(strArb), range: fc.constant(ZERO) }),
  fc.record({ tag: fc.constant('frame' as const), id: nameArb, label: some(strArb), members: list(refArb, 1), range: fc.constant(ZERO) }),
  fc.record({ tag: fc.constant('on' as const), target: refArb, annotation: annotationArb, range: fc.constant(ZERO) }),
  fc.record({ tag: fc.constant('link' as const), source: refArb, target: refArb, label: some(strArb), range: fc.constant(ZERO) }),
)
const componentItemArb: fc.Arbitrary<ComponentItem> = fc.oneof(
  fc.record({
    tag: fc.constant('port' as const),
    direction: fc.constantFrom('in' as const, 'out' as const),
    name: nameArb,
    type: some(typeExprArb),
    optional: fc.boolean(),
    multiple: fc.boolean(),
    validate: some(strArb),
    range: fc.constant(ZERO),
  }),
  fc.record({ tag: fc.constant('listing' as const), kind: fc.constantFrom('throws' as const, 'logs' as const, 'env' as const, 'config' as const), names: list(nameArb, 1), range: fc.constant(ZERO) }),
  fc.record({ tag: fc.constant('var' as const), name: nameArb, type: some(typeExprArb), format: some(strArb), range: fc.constant(ZERO) }),
  fc.record({ tag: fc.constant('inside' as const), body: list(stmtArb), range: fc.constant(ZERO) }),
  bodyAttrArb,
)
const entryArb: fc.Arbitrary<EntryDecl> = fc.record({
  tag: fc.constant('entry' as const),
  key: strArb,
  type: some(typeExprArb),
  default: some(strArb),
  options: some(list(strArb)),
  section: some(strArb),
  note: some(strArb),
  defines: some(nameArb),
  range: fc.constant(ZERO),
})
const resourceArb: fc.Arbitrary<ResourceDecl> = fc
  .record({ kind: fc.constantFrom(...RESOURCE_KINDS), id: nameArb, label: some(strArb), attrs: list(headerAttrArb) })
  .chain((r) => {
    const body =
      r.kind === 'component'
        ? list(componentItemArb).map((items) => ({ kind: 'component' as const, items }))
        : r.kind === 'configuration'
          ? list(entryArb).map((entries) => ({ kind: 'configuration' as const, entries }))
          : fc.constant(null)
    return body.map((b): ResourceDecl => ({ tag: 'resource', ...r, body: r.kind === 'component' || r.kind === 'configuration' ? b : null, range: ZERO }))
  })
const itemArb: fc.Arbitrary<Item> = fc.oneof(
  resourceArb,
  fc.record({ tag: fc.constant('catalog' as const), kind: fc.constantFrom('log' as const, 'env' as const), name: nameArb, note: fc.constant(null), range: fc.constant(ZERO) }),
    fc.record({ tag: fc.constant('catalog' as const), kind: fc.constant('exception' as const), name: nameArb, note: fc.option(strArb, { nil: null }), range: fc.constant(ZERO) }),
  testsOfArb,
  fc.record({ tag: fc.constant('diagram' as const), name: nameArb, e2e: fc.constant(null), body: list(stmtArb), range: fc.constant(ZERO) }),
  fc.record({ tag: fc.constant('diagram' as const), name: strArb, e2e: fc.record({ file: some(strArb), range: fc.constant(ZERO) }), body: list(stmtArb), range: fc.constant(ZERO) }),
  fc.record({
    tag: fc.constant('type' as const),
    name: nameArb,
    shape: fc.oneof(
      fc.constant({ kind: 'primitive' as const }),
      fc.record({ kind: fc.constant('enum' as const), values: list(nameArb) }),
      fc.record({ kind: fc.constant('struct' as const), fields: list(fc.record({ name: nameArb, type: typeExprArb })) }),
    ),
    range: fc.constant(ZERO),
  }),
)
export const fileArb: fc.Arbitrary<File> = fc.record({
  project: some(fc.record({ name: strArb, description: some(strArb), range: fc.constant(ZERO) })),
  items: fc.array(itemArb, { maxLength: 5 }),
})
