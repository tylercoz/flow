import { attrsOf, type AnnotationAttr, type Attr, type ComponentItem, type DiagramStmt, type File, type Name, type Ref, type ResourceDecl, type ResourceKindWord, type TestsAttr, type TypeDecl } from './Ast'
import { DiagnosticSink, type SourceRange } from './diagnostics'
// Name resolution and the checks that need no workspace. It turns the AST into `Bound`, where every reference points at
// a declaration, so the Compiler only translates and never has to look a name up twice.
export type HandleRole = 'input' | 'output' | 'exception' | 'log' | 'environment' | 'configuration' | 'local'
// `name` is the DSL name: a port name, a catalog name, `Config.key` for a configuration entry, or a variable name.
export type HandleRef = { role: HandleRole; name: string }
export type Endpoint = { kind: 'node'; node: string; handle: HandleRef | null } | { kind: 'self'; handle: HandleRef }
export type BoundNode =
  | { kind: 'placement'; name: string; resource: string; range: SourceRange }
  | { kind: 'shape'; shape: 'box' | 'diamond'; name: string; label: string; range: SourceRange }
  | { kind: 'frame'; name: string; label: string; members: string[]; range: SourceRange }
export type BoundLink = { source: Endpoint; target: Endpoint; label: string | null; range: SourceRange }
export type BoundAnnotation = { node: string; annotation: AnnotationAttr }
// `key` names the diagram in ids: `diagram:Main` or `inside:Auth`. `owner` is the component whose `inside` block it is.
// `e2e` is the spec file of an end-to-end diagram; the Compiler numbers its links in source order.
export type BoundDiagram = { key: string; name: string; owner: string | null; e2e: { file: string } | null; nodes: BoundNode[]; links: BoundLink[]; annotations: BoundAnnotation[] }
// `tests` holds each resource's test blocks, written on it or added by a top-level `tests Name "file" { ... }`.
export type Bound = { resources: ResourceDecl[]; types: TypeDecl[]; diagrams: BoundDiagram[]; tests: ReadonlyMap<string, TestsAttr[]> }
// Which handles can start or end a link where. Outside a component only ports are reachable; inside it, its own
// variables and configuration entries are too. Names need to be unique per lookup, not across them, so `in data` and
// `out data` may coexist.
const OUTER_SOURCE: readonly HandleRole[] = ['output', 'exception', 'log']
const OUTER_TARGET: readonly HandleRole[] = ['input']
const SELF_SOURCE: readonly HandleRole[] = ['input', 'environment', 'configuration', 'local']
const SELF_TARGET: readonly HandleRole[] = ['output', 'exception', 'log', 'local']
type Lookup = Map<string, HandleRole>
type Scope = { id: string; outerSource: Lookup; outerTarget: Lookup; selfSource: Lookup; selfTarget: Lookup; inside: DiagramStmt[] | null }
// Attributes each kind accepts, besides the note and annotations every kind accepts.
const ATTRS: Record<ResourceKindWord, readonly string[]> = {
  user: [],
  database: [],
  component: [],
  text: [],
  artifact: ['type', 'format', 'example'],
  'input-object': ['type', 'example'],
  configuration: ['format', 'preview'],
  repository: ['remote'],
  directory: ['path', 'contains'],
  library: ['contains'],
}
const TYPED: readonly ResourceKindWord[] = ['artifact', 'input-object']
const attrKey = (a: Attr): string => (a.tag === 'text' ? a.key : a.tag)
export class Binder {
  private readonly sink: DiagnosticSink
  private resources = new Map<string, ResourceDecl>()
  private scopes = new Map<string, Scope>()
  constructor(sink: DiagnosticSink) {
    this.sink = sink
  }
  bind(file: File): Bound {
    this.resources = new Map()
    this.scopes = new Map()
    const types = this.collectTypes(file)
    const resources = this.collectResources(file)
    resources.forEach((r) => this.checkResource(r))
    resources.filter((r) => r.kind === 'component').forEach((r) => this.scopes.set(r.id.value, this.bindComponent(r)))
    const diagrams = this.bindTopDiagrams(file)
    for (const r of resources) {
      const inside = this.scopes.get(r.id.value)?.inside
      if (inside) diagrams.push(this.bindDiagram(inside, `inside:${r.id.value}`, r.id.value, r.id.value))
    }
    return { resources, types, diagrams, tests: this.collectTests(file, resources) }
  }
  private collectTypes(file: File): TypeDecl[] {
    const seen = new Set<string>()
    const types: TypeDecl[] = []
    for (const item of file.items) {
      if (item.tag !== 'type') continue
      if (item.shape.kind === 'struct') {
        for (const f of item.shape.fields) {
          if (f.type.names.length > 1 || f.type.nullable) this.sink.error(f.type.range, 'A struct field has one plain type, without | or ?')
        }
      }
      if (seen.has(item.name.value)) this.sink.error(item.name.range, `Type '${item.name.value}' is already declared`)
      else {
        seen.add(item.name.value)
        types.push(item)
      }
    }
    return types
  }
  private collectResources(file: File): ResourceDecl[] {
    const list: ResourceDecl[] = []
    for (const item of file.items) {
      if (item.tag !== 'resource') continue
      if (this.resources.has(item.id.value)) this.sink.error(item.id.range, `'${item.id.value}' is already declared as a ${this.resources.get(item.id.value)!.kind}`)
      else {
        this.resources.set(item.id.value, item)
        list.push(item)
      }
    }
    return list
  }
  // --- resources ---
  private checkResource(r: ResourceDecl): void {
    const allowed = ATTRS[r.kind]
    const seen = new Set<string>()
    for (const a of attrsOf(r)) {
      const key = attrKey(a)
      if (a.tag === 'tests') continue
      if (a.tag === 'annotation' || key === 'note') {
        if (key === 'note' && seen.has(key)) this.sink.error(a.range, `'note' is given twice`)
        seen.add(key)
        continue
      }
      if (!allowed.includes(key)) this.sink.error(a.range, `A ${r.kind} has no '${key === 'type' ? ': Type' : key}'`)
      else if (seen.has(key)) this.sink.error(a.range, `'${key}' is given twice`)
      seen.add(key)
    }
    if (TYPED.includes(r.kind) && !seen.has('type')) this.sink.error(r.id.range, `An ${r.kind} needs a type, for example: ${r.kind} ${r.id.value} : string`)
    for (const a of r.attrs) if (a.tag === 'contains') a.names.forEach((n) => this.requireResource(n))
    if (r.body?.kind === 'configuration') {
      const keys = new Set<string>()
      for (const e of r.body.entries) {
        if (keys.has(e.key.value)) this.sink.error(e.key.range, `Duplicate entry '${e.key.value}' in ${r.id.value}`)
        keys.add(e.key.value)
      }
    }
  }
  private collectTests(file: File, resources: readonly ResourceDecl[]): Map<string, TestsAttr[]> {
    const tests = new Map(resources.map((r) => [r.id.value, attrsOf(r).filter((a): a is TestsAttr => a.tag === 'tests')]))
    for (const item of file.items) {
      if (item.tag === 'testsOf' && this.requireResource(item.resource)) tests.get(item.resource.value)!.push(item.block)
    }
    for (const blocks of tests.values()) {
      const files = new Set<string>()
      blocks.forEach((b) => this.checkTests(b, files))
    }
    return tests
  }
  // One block per test file, and a title once per block.
  private checkTests(block: TestsAttr, files: Set<string>): void {
    if (files.has(block.file.value)) this.sink.error(block.file.range, `Tests for '${block.file.value}' are listed twice; keep one block per file`)
    files.add(block.file.value)
    const titles = new Set<string>()
    for (const t of block.tests) {
      if (titles.has(t.title.value)) this.sink.error(t.title.range, `Duplicate test '${t.title.value}' in ${block.file.value}`)
      titles.add(t.title.value)
    }
  }
  private requireResource(name: Name): ResourceDecl | undefined {
    const found = this.resources.get(name.value)
    if (!found) this.sink.error(name.range, `Unknown resource '${name.value}'`)
    return found
  }
  // --- components ---
  private bindComponent(r: ResourceDecl): Scope {
    const scope: Scope = { id: r.id.value, outerSource: new Map(), outerTarget: new Map(), selfSource: new Map(), selfTarget: new Map(), inside: null }
    const add = (role: HandleRole, name: string, range: SourceRange): void => {
      const targets: [readonly HandleRole[], Lookup][] = [
        [OUTER_SOURCE, scope.outerSource],
        [OUTER_TARGET, scope.outerTarget],
        [SELF_SOURCE, scope.selfSource],
        [SELF_TARGET, scope.selfTarget],
      ]
      const lookups = targets.filter(([roles]) => roles.includes(role)).map(([, lookup]) => lookup)
      if (lookups.some((l) => l.has(name))) {
        this.sink.error(range, `'${name}' is already used by a port or variable of ${r.id.value}`)
        return
      }
      lookups.forEach((l) => l.set(name, role))
    }
    for (const item of r.body?.kind === 'component' ? r.body.items : []) this.bindComponentItem(item, scope, add)
    return scope
  }
  private bindComponentItem(item: ComponentItem, scope: Scope, add: (role: HandleRole, name: string, range: SourceRange) => void): void {
    switch (item.tag) {
      case 'port':
        if (item.direction === 'out' && (item.optional || item.multiple)) this.sink.error(item.range, "'optional' and 'multiple' apply to inputs only")
        add(item.direction === 'in' ? 'input' : 'output', item.name.value, item.name.range)
        return
      case 'var':
        add('local', item.name.value, item.name.range)
        return
      case 'listing':
        for (const n of item.names) {
          if (item.kind === 'throws') add('exception', n.value, n.range)
          else if (item.kind === 'logs') add('log', n.value, n.range)
          else if (item.kind === 'env') add('environment', n.value, n.range)
          else this.bindConfigListing(n, add)
        }
        return
      case 'inside':
        if (scope.inside) this.sink.error(item.range, `${scope.id} has more than one 'inside' block`)
        else scope.inside = item.body
        return
      default:
        return
    }
  }
  // Each entry of a listed configuration is a handle named `Config.key`.
  private bindConfigListing(name: Name, add: (role: HandleRole, name: string, range: SourceRange) => void): void {
    const config = this.requireResource(name)
    if (!config) return
    if (config.kind !== 'configuration') {
      this.sink.error(name.range, `'${name.value}' is a ${config.kind}, not a configuration`)
      return
    }
    if (config.body?.kind === 'configuration') for (const e of config.body.entries) add('configuration', `${name.value}.${e.key.value}`, name.range)
  }
  // --- diagrams ---
  private bindTopDiagrams(file: File): BoundDiagram[] {
    const seen = new Set<string>()
    const out: BoundDiagram[] = []
    for (const item of file.items) {
      if (item.tag !== 'diagram') continue
      if (seen.has(item.name.value)) {
        this.sink.error(item.name.range, `Diagram '${item.name.value}' is already declared`)
        continue
      }
      seen.add(item.name.value)
      if (item.e2e && !item.e2e.file) this.sink.error(item.e2e.range, 'An e2e diagram needs the spec file: e2e file "e2e/name.spec.ts"')
      const diagram = this.bindDiagram(item.body, `diagram:${item.name.value}`, item.name.value, null)
      if (item.e2e?.file) diagram.e2e = { file: item.e2e.file.value }
      out.push(diagram)
    }
    return out
  }
  private bindDiagram(body: readonly DiagramStmt[], key: string, name: string, owner: string | null): BoundDiagram {
    const scope = owner ? this.scopes.get(owner) ?? null : null
    const diagram: BoundDiagram = { key, name, owner, e2e: null, nodes: [], links: [], annotations: [] }
    const declared = this.declareNodes(body)
    const nodes = new Map<string, BoundNode>()
    // A node enters the diagram when text first mentions it, so the node order follows the text.
    const touch = (n: Name): BoundNode | undefined => {
      const existing = nodes.get(n.value)
      if (existing) return existing
      let node: BoundNode | undefined = declared.get(n.value)
      if (!node) {
        const resource = this.resources.get(n.value)
        if (!resource) {
          this.sink.error(n.range, `Unknown name '${n.value}'. Declare a resource with that name, or a box, diamond or frame in this diagram`)
          return undefined
        }
        node = { kind: 'placement', name: n.value, resource: n.value, range: n.range }
      }
      nodes.set(n.value, node)
      diagram.nodes.push(node)
      return node
    }
    const endpoint = (ref: Ref, role: 'source' | 'target'): Endpoint | null => this.endpoint(ref, role, scope, touch)
    for (const stmt of body) {
      switch (stmt.tag) {
        case 'use':
          // An unknown resource was reported where the name was declared.
          if (declared.has((stmt.alias ?? stmt.resource).value)) touch(stmt.alias ?? stmt.resource)
          break
        case 'shape':
          touch(stmt.id)
          break
        case 'frame': {
          const frame = touch(stmt.id)
          if (frame?.kind === 'frame') for (const m of stmt.members) this.frameMember(frame, m, touch)
          break
        }
        case 'on':
          this.annotate(stmt.target, stmt.annotation, diagram, touch)
          break
        case 'link': {
          const source = endpoint(stmt.source, 'source')
          const target = endpoint(stmt.target, 'target')
          if (source && target) diagram.links.push({ source, target, label: stmt.label?.value ?? null, range: stmt.range })
        }
      }
    }
    this.checkFrames(diagram, body)
    return diagram
  }
  // Explicit names: placements from `use`, shapes and frames. Everything else a diagram mentions is a resource placed once.
  private declareNodes(body: readonly DiagramStmt[]): Map<string, BoundNode> {
    const declared = new Map<string, BoundNode>()
    const declare = (name: Name, node: BoundNode, hint: string): void => {
      if (declared.has(name.value)) this.sink.error(name.range, `'${name.value}' is already declared in this diagram${hint}`)
      else declared.set(name.value, node)
    }
    for (const stmt of body) {
      if (stmt.tag === 'use') {
        const resource = this.requireResource(stmt.resource)
        const name = stmt.alias ?? stmt.resource
        if (!resource) continue
        if (stmt.alias && this.resources.has(stmt.alias.value) && stmt.alias.value !== stmt.resource.value) {
          this.sink.error(stmt.alias.range, `The alias '${stmt.alias.value}' hides the resource with that name`)
          continue
        }
        declare(name, { kind: 'placement', name: name.value, resource: stmt.resource.value, range: name.range }, "; place it again with 'use X as Other'")
      } else if (stmt.tag === 'shape') {
        declare(stmt.id, { kind: 'shape', shape: stmt.kind, name: stmt.id.value, label: stmt.label?.value ?? stmt.id.value, range: stmt.id.range }, '')
      } else if (stmt.tag === 'frame') {
        declare(stmt.id, { kind: 'frame', name: stmt.id.value, label: stmt.label?.value ?? stmt.id.value, members: [], range: stmt.id.range }, '')
      }
    }
    return declared
  }
  private frameMember(frame: Extract<BoundNode, { kind: 'frame' }>, ref: Ref, touch: (n: Name) => BoundNode | undefined): void {
    if (ref.self || ref.parts.length > 1) {
      this.sink.error(ref.range, 'A frame holds nodes, not ports or handles')
      return
    }
    const member = touch(ref.parts[0])
    if (!member) return
    if (member === frame) this.sink.error(ref.range, 'A frame cannot contain itself')
    else if (!frame.members.includes(member.name)) frame.members.push(member.name)
  }
  private annotate(target: Ref, annotation: AnnotationAttr, diagram: BoundDiagram, touch: (n: Name) => BoundNode | undefined): void {
    if (target.self || target.parts.length > 1) {
      this.sink.error(target.range, 'An annotation goes on a node, not on a port or handle')
      return
    }
    const node = touch(target.parts[0])
    if (!node) return
    if (node.kind !== 'placement') this.sink.error(target.range, `Only a resource can have an annotation, not a ${node.kind === 'frame' ? 'frame' : node.shape}`)
    else diagram.annotations.push({ node: node.name, annotation })
  }
  // A node is in at most one frame, and frames do not contain each other in a loop.
  private checkFrames(diagram: BoundDiagram, body: readonly DiagramStmt[]): void {
    const frames = diagram.nodes.filter((n): n is Extract<BoundNode, { kind: 'frame' }> => n.kind === 'frame')
    const owner = new Map<string, string>()
    for (const f of frames) {
      for (const m of f.members) {
        const other = owner.get(m)
        if (other) this.sink.error(frameRange(body, f.name), `'${m}' is already in frame '${other}'`)
        else owner.set(m, f.name)
      }
    }
    for (const f of frames) {
      const seen = new Set<string>([f.name])
      for (let up = owner.get(f.name); up; up = owner.get(up)) {
        if (seen.has(up)) {
          this.sink.error(f.range, `Frame '${f.name}' is inside itself`)
          break
        }
        seen.add(up)
      }
    }
  }
  private endpoint(ref: Ref, role: 'source' | 'target', scope: Scope | null, touch: (n: Name) => BoundNode | undefined): Endpoint | null {
    if (ref.self) {
      if (!scope) {
        this.sink.error(ref.range, "'self' only works inside a component's 'inside' block")
        return null
      }
      const name = ref.parts.map((p) => p.value).join('.')
      const lookup = role === 'source' ? scope.selfSource : scope.selfTarget
      const found = lookup.get(name)
      if (!found) {
        const other = (role === 'source' ? scope.selfTarget : scope.selfSource).get(name)
        this.sink.error(ref.range, other ? `'${name}' is an ${other}, which ${role === 'source' ? 'only receives links' : 'only starts links'} inside ${scope.id}` : `${scope.id} has no port or variable '${name}'`)
        return null
      }
      return { kind: 'self', handle: { role: found, name } }
    }
    const node = touch(ref.parts[0])
    if (!node) return null
    if (ref.parts.length === 1) return { kind: 'node', node: node.name, handle: null }
    const handle = ref.parts.slice(1).map((p) => p.value).join('.')
    if (node.kind !== 'placement') {
      this.sink.error(ref.range, `'${node.name}' is a ${node.kind === 'frame' ? 'frame' : node.shape} and has no ports`)
      return null
    }
    const resource = this.resources.get(node.resource)!
    const inner = this.scopes.get(resource.id.value)
    if (!inner) {
      this.sink.error(ref.range, `'${node.resource}' is a ${resource.kind} and has no ports`)
      return null
    }
    const found = (role === 'source' ? inner.outerSource : inner.outerTarget).get(handle)
    if (!found) {
      this.sink.error(ref.range, `${resource.id.value} has no ${role === 'source' ? 'output, exception or log' : 'input'} '${handle}'`)
      return null
    }
    return { kind: 'node', node: node.name, handle: { role: found, name: handle } }
  }
}
function frameRange(body: readonly DiagramStmt[], name: string): SourceRange {
  const stmt = body.find((s) => s.tag === 'frame' && s.id.value === name)
  return stmt!.range
}
