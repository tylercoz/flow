import type { SourceRange } from './diagnostics'
// One type per grammar rule, each with the source range the diagnostics point at.
export type Name = { value: string; range: SourceRange }
export type Str = { value: string; range: SourceRange }
// `names` is a union when it has several; `nullable` covers the whole union.
export type TypeExpr = { names: Name[]; nullable: boolean; range: SourceRange }
// Reference to a node, optionally with a handle path: `Auth`, `Auth.token`, `self.AuthSettings.db.host`.
export type Ref = { self: boolean; parts: Name[]; range: SourceRange }
export const RESOURCE_KINDS = ['user', 'database', 'repository', 'artifact', 'input-object', 'component', 'text', 'configuration', 'directory', 'library'] as const
export type ResourceKindWord = (typeof RESOURCE_KINDS)[number]
export const ANNOTATION_KINDS = ['decision', 'issue', 'todo', 'change', 'edge-case', 'assumption'] as const
export type AnnotationKindWord = (typeof ANNOTATION_KINDS)[number]
export const TEXT_ATTRS = ['note', 'format', 'example', 'remote', 'path'] as const
export type TextAttrKey = (typeof TEXT_ATTRS)[number]
export type AnnotationAttr = { tag: 'annotation'; kind: AnnotationKindWord; text: Str; done: boolean; range: SourceRange }
export type Attr =
  | { tag: 'text'; key: TextAttrKey; value: Str; range: SourceRange }
  // `: Type`, the one type of an artifact or input-object.
  | { tag: 'type'; name: Name; range: SourceRange }
  | { tag: 'contains'; names: Name[]; range: SourceRange }
  | { tag: 'preview'; range: SourceRange }
  | TestsAttr
  | AnnotationAttr
// Unit tests of one test file: `tests "src/a.test.ts" { "title" note "what it checks", "other" }`. Any resource kind may have them.
export type TestDecl = { title: Str; note: Str | null }
export type TestsAttr = { tag: 'tests'; file: Str; tests: TestDecl[]; range: SourceRange }
export type PortDecl = { tag: 'port'; direction: 'in' | 'out'; name: Name; type: TypeExpr | null; optional: boolean; multiple: boolean; validate: Str | null; range: SourceRange }
export type ListingKind = 'throws' | 'logs' | 'env' | 'config'
export type Listing = { tag: 'listing'; kind: ListingKind; names: Name[]; range: SourceRange }
export type VarDecl = { tag: 'var'; name: Name; type: TypeExpr | null; format: Str | null; range: SourceRange }
export type Inside = { tag: 'inside'; body: DiagramStmt[]; range: SourceRange }
export type ComponentItem = PortDecl | Listing | VarDecl | Inside | Attr
const ATTR_TAGS: ReadonlySet<string> = new Set(['text', 'type', 'contains', 'preview', 'tests', 'annotation'])
export const isAttr = (item: ComponentItem): item is Attr => ATTR_TAGS.has(item.tag)
export type EntryDecl = {
  tag: 'entry'
  key: Str
  type: TypeExpr | null
  default: Str | null
  options: Str[] | null
  section: Str | null
  note: Str | null
  defines: Name | null
  range: SourceRange
}
export type ResourceBody = { kind: 'component'; items: ComponentItem[] } | { kind: 'configuration'; entries: EntryDecl[] }
export type ResourceDecl = { tag: 'resource'; kind: ResourceKindWord; id: Name; label: Str | null; attrs: Attr[]; body: ResourceBody | null; range: SourceRange }
// A component may repeat its note and annotations inside its block; both places describe the same resource.
export const attrsOf = (r: ResourceDecl): Attr[] => (r.body?.kind === 'component' ? [...r.attrs, ...r.body.items.filter(isAttr)] : r.attrs)
export type TypeShapeDecl =
  | { kind: 'primitive' }
  | { kind: 'enum'; values: Name[] }
  | { kind: 'struct'; fields: { name: Name; type: TypeExpr }[] }
export type TypeDecl = { tag: 'type'; name: Name; shape: TypeShapeDecl; range: SourceRange }
export type CatalogKind = 'exception' | 'log' | 'env'
// Only an exception takes a note; log and env stay bare names.
export type CatalogDecl = { tag: 'catalog'; kind: CatalogKind; name: Name; note: Str | null; range: SourceRange }
export type UseStmt = { tag: 'use'; resource: Name; alias: Name | null; range: SourceRange }
export type ShapeStmt = { tag: 'shape'; kind: 'box' | 'diamond'; id: Name; label: Str | null; range: SourceRange }
export type FrameStmt = { tag: 'frame'; id: Name; label: Str | null; members: Ref[]; range: SourceRange }
export type OnStmt = { tag: 'on'; target: Ref; annotation: AnnotationAttr; range: SourceRange }
export type LinkStmt = { tag: 'link'; source: Ref; target: Ref; label: Str | null; range: SourceRange }
export type DiagramStmt = UseStmt | ShapeStmt | FrameStmt | OnStmt | LinkStmt
// `diagram "Name" e2e file "e2e/x.spec.ts" { ... }`: a diagram of what one end-to-end test exercises. `file` is null when missing, which the Binder reports.
export type E2eDecl = { file: Str | null; range: SourceRange }
export type DiagramDecl = { tag: 'diagram'; name: Name; e2e: E2eDecl | null; body: DiagramStmt[]; range: SourceRange }
// `tests Auth "src/Auth.test.ts" { ... }` at the top level adds a block to a resource declared elsewhere, so a generated file can list tests without touching the file that declares the resource.
export type TestsOfDecl = { tag: 'testsOf'; resource: Name; block: TestsAttr; range: SourceRange }
export type Item = TypeDecl | CatalogDecl | ResourceDecl | DiagramDecl | TestsOfDecl
export type ProjectDecl = { name: Str; description: Str | null; range: SourceRange }
export type File = { project: ProjectDecl | null; items: Item[] }
