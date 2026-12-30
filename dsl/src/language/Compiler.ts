import { DomainError } from '../domain/DomainError'
import type { NewConfigEntry } from '../domain/ConfigEntry'
import { ConfigEntryRules } from '../domain/ConfigEntryRules'
import type { Diagram } from '../domain/Diagram'
import type { NewLocalVariable } from '../domain/LocalVariable'
import type { Position } from '../domain/NodeBounds'
import type { NewPort } from '../domain/Port'
import type { Resource } from '../domain/Resource'
import type { TestBlock } from '../domain/TestBlock'
import { Workspace } from '../domain/Workspace'
import { attrsOf, type EntryDecl, type File, type PortDecl, type ResourceDecl, type TypeExpr } from './Ast'
import type { Bound, BoundDiagram, BoundNode, Endpoint, HandleRef } from './Binder'
import { DiagnosticSink, type SourceRange } from './diagnostics'
import type { ScopedIdGenerator } from './ScopedIdGenerator'
// Positions are the layout's job; the domain only needs a value.
const ORIGIN: Position = { x: 0, y: 0 }
// Fixed by the left-to-right layout: links leave a node on its right side and enter on its left side.
const SOURCE_SIDE = 'right'
const TARGET_SIDE = 'left'
// Fixed so two compiles of the same text give equal snapshots.
const EPOCH = '1970-01-01T00:00:00.000Z'
type CatalogKind = 'exception' | 'log' | 'env'
// Optional model fields are left out instead of stored as false or undefined, as the domain does for data it loads.
const omitEmpty = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== false)) as T
// Builds a Workspace from a bound file by calling the domain API, so every domain rule applies. Each domain call runs
// under an id scope named after what it creates, which is what keeps ids stable across edits. A DomainError becomes a
// diagnostic at the statement being compiled and compilation goes on with the next one.
export class Compiler {
  private readonly ids: ScopedIdGenerator
  private readonly sink: DiagnosticSink
  private ws!: Workspace
  private readonly typeIds = new Map<string, string>()
  private readonly catalogIds: Record<CatalogKind, Map<string, string>> = { exception: new Map(), log: new Map(), env: new Map() }
  private readonly resources = new Map<string, Resource>()
  // `component|role|name` to the id the domain gave that handle.
  private readonly handleIds = new Map<string, string>()
  constructor(ids: ScopedIdGenerator, sink: DiagnosticSink) {
    this.ids = ids
    this.sink = sink
  }
  compile(file: File, bound: Bound): Workspace {
    this.ids.setScope('builtin')
    this.ws = Workspace.empty(this.ids, () => EPOCH)
    this.ws.types.forEach((t) => this.typeIds.set(t.name, t.id))
    if (file.project) {
      this.ws.setProjectName(file.project.name.value)
      this.ws.setProjectDescription(file.project.description?.value ?? '')
    }
    for (const item of file.items) {
      if (item.tag !== 'catalog') continue
      const id = this.catalogId(item.kind, item.name.value)
      if (item.note) this.ws.setExceptionNote(id, item.note.value)
    }
    this.compileTypes(bound)
    for (const r of bound.resources) this.compileResource(r, bound)
    for (const r of bound.resources) if (r.body?.kind === 'configuration') this.compileEntries(r, r.body.entries)
    for (const r of bound.resources) this.compileMembers(r)
    for (const r of bound.resources) if (r.kind === 'component') this.compileComponent(r)
    this.compileDiagrams(bound)
    return this.ws
  }
  private guard<T>(range: SourceRange, fn: () => T): T | undefined {
    try {
      return fn()
    } catch (e) {
      if (!(e instanceof DomainError)) throw e
      this.sink.error(range, e.message)
      return undefined
    }
  }
  // --- catalogs and types ---
  private catalogId(kind: CatalogKind, name: string): string {
    const known = this.catalogIds[kind].get(name)
    if (known) return known
    this.ids.setScope(`${kind}:${name}`)
    const entry = kind === 'exception' ? this.ws.addException(name) : kind === 'log' ? this.ws.addLogChannel(name) : this.ws.addEnvironmentVariable(name)
    this.catalogIds[kind].set(name, entry.id)
    return entry.id
  }
  private typeId(name: string): string {
    const known = this.typeIds.get(name)
    if (known) return known
    this.ids.setScope(`type:${name}`)
    const id = this.ws.addType(name).id
    this.typeIds.set(name, id)
    return id
  }
  private typeFields(expr: TypeExpr | null): { typeIds: string[]; nullable?: true } {
    return expr ? { typeIds: expr.names.map((n) => this.typeId(n.value)), ...(expr.nullable && { nullable: true as const }) } : { typeIds: [] }
  }
  // Every name is declared before any shape is set, so a struct may use a type declared after it.
  private compileTypes(bound: Bound): void {
    for (const t of bound.types) this.typeId(t.name.value)
    for (const t of bound.types) {
      const shape = t.shape
      if (shape.kind === 'primitive') continue
      const id = this.typeId(t.name.value)
      this.guard(t.range, () =>
        this.ws.setTypeShape(id, {
          kind: shape.kind,
          values: shape.kind === 'enum' ? shape.values.map((v) => v.value) : [],
          fields: shape.kind === 'struct' ? shape.fields.map((f) => ({ name: f.name.value, typeId: this.typeId(f.type.names[0].value) })) : [],
        }),
      )
    }
  }
  // --- resources ---
  private compileResource(r: ResourceDecl, bound: Bound): void {
    const attrs = attrsOf(r)
    const typeAttr = attrs.find((a) => a.tag === 'type')
    this.ids.setScope(`res:${r.id.value}`)
    const resource = this.guard(r.id.range, () =>
      this.ws.createResource({ kind: r.kind, name: r.label?.value ?? r.id.value, ...(typeAttr?.tag === 'type' && { typeId: this.typeId(typeAttr.name.value) }) }),
    )
    if (!resource) return
    this.resources.set(r.id.value, resource)
    for (const a of attrs) {
      if (a.tag === 'text') {
        const apply = { note: resource.setNote, format: resource.setFormat, example: resource.setExample, remote: resource.setRemote, path: resource.setPath }[a.key]
        this.guard(a.range, () => apply.call(resource, a.value.value))
      } else if (a.tag === 'preview') {
        resource.setShowPreview(true)
      } else if (a.tag === 'annotation') {
        this.annotate(a, resource.id, 'resource')
      }
    }
    const tests: TestBlock[] = (bound.tests.get(r.id.value) ?? []).map((b) => ({ file: b.file.value, tests: b.tests.map((t) => omitEmpty({ title: t.title.value, note: t.note?.value })) }))
    if (tests.length > 0) resource.setTests(tests)
  }
  private annotate(a: { kind: Parameters<Workspace['addAnnotation']>[0]['kind']; text: { value: string }; done: boolean }, targetId: string, targetKind: 'resource' | 'placement'): void {
    this.ids.setScope(`ann:${targetId}`)
    this.ws.addAnnotation({ kind: a.kind, text: a.text.value, targetId, targetKind, status: a.done ? 'done' : 'open' })
  }
  private compileEntries(r: ResourceDecl, entries: readonly EntryDecl[]): void {
    const resource = this.resources.get(r.id.value)
    if (!resource) return
    const built = entries.map((e): [EntryDecl, NewConfigEntry] => [
      e,
      omitEmpty({
        id: `entry:${r.id.value}.${e.key.value}`,
        key: e.key.value,
        ...this.typeFields(e.type),
        note: e.note?.value ?? '',
        options: e.options?.map((o) => o.value),
        default: e.default?.value,
        section: e.section?.value,
        definesEnvVariableId: e.defines ? this.catalogId('env', e.defines.value) : undefined,
      }) as NewConfigEntry,
    ])
    // Checked one by one so each problem points at its own entry; the domain would reject the list as a whole.
    let valid = true
    for (const [decl, entry] of built) {
      valid = this.guard(decl.range, () => (ConfigEntryRules.check(entry, resource.format ?? ''), true)) !== undefined && valid
    }
    if (valid) this.guard(r.id.range, () => this.ws.setConfigEntries(resource.id, built.map(([, e]) => e)))
  }
  private compileMembers(r: ResourceDecl): void {
    const resource = this.resources.get(r.id.value)
    const contains = r.attrs.find((a) => a.tag === 'contains')
    if (!resource || contains?.tag !== 'contains') return
    const members = contains.names.flatMap((n) => this.resources.get(n.value)?.id ?? [])
    this.guard(contains.range, () => this.ws.setMembers(resource.id, members))
  }
  // --- components ---
  private compileComponent(r: ResourceDecl): void {
    const resource = this.resources.get(r.id.value)
    if (!resource?.definition || r.body?.kind !== 'component') return
    const comp = r.id.value
    const items = r.body.items
    const ports = (direction: 'in' | 'out'): PortDecl[] => items.filter((i): i is PortDecl => i.tag === 'port' && i.direction === direction)
    for (const [field, direction, role] of [['inputs', 'in', 'input'], ['outputs', 'out', 'output']] as const) {
      const list = ports(direction).map((p): NewPort => {
        const id = `port:${comp}.${direction}.${p.name.value}`
        this.handleIds.set(`${comp}|${role}|${p.name.value}`, id)
        return omitEmpty({ id, name: p.name.value, ...this.typeFields(p.type), optional: p.optional, multiple: p.multiple, validation: p.validate?.value }) as NewPort
      })
      this.guard(r.id.range, () => this.ws.setPorts(resource.id, field, list))
    }
    const names = (kind: 'throws' | 'logs' | 'env' | 'config') =>
      items.flatMap((i) => (i.tag === 'listing' && i.kind === kind ? i.names.map((n) => n.value) : []))
    const channel = (kind: CatalogKind, role: HandleRef['role'], listed: string[]): string[] =>
      listed.map((n) => {
        const id = this.catalogId(kind, n)
        this.handleIds.set(`${comp}|${role}|${n}`, id)
        return id
      })
    resource.definition.setExceptions(channel('exception', 'exception', names('throws')))
    resource.definition.setLogs(channel('log', 'log', names('logs')))
    resource.definition.setEnvironmentVariables(channel('env', 'environment', names('env')))
    const configs = names('config').flatMap((n) => this.resources.get(n) ?? [])
    resource.definition.setConfigurations(configs.map((c) => c.id))
    for (const name of names('config')) {
      const entries = this.resources.get(name)?.entries ?? []
      for (const e of entries) this.handleIds.set(`${comp}|configuration|${name}.${e.key}`, e.id)
    }
    const locals = items.flatMap((i) => (i.tag === 'var' ? [i] : []))
    const variables = locals.map((v): NewLocalVariable => {
      const id = `local:${comp}.${v.name.value}`
      this.handleIds.set(`${comp}|local|${v.name.value}`, id)
      return omitEmpty({ id, name: v.name.value, ...this.typeFields(v.type), format: v.format?.value }) as NewLocalVariable
    })
    resource.definition.setLocalVariables(variables)
  }
  // --- diagrams ---
  private compileDiagrams(bound: Bound): void {
    // The first ordinary diagram is the root; an end-to-end diagram is never the one shown on start.
    const tops = bound.diagrams.filter((d) => d.owner === null && !d.e2e)
    const e2es = bound.diagrams.filter((d) => d.e2e)
    const targets = new Map<string, Diagram>()
    this.ws.renameDiagram(this.ws.root.id, tops[0]?.name ?? 'Main')
    tops.forEach((d, i) => {
      if (i > 0) {
        this.ids.setScope(d.key)
        targets.set(d.key, this.ws.addDiagram(d.name))
      } else {
        targets.set(d.key, this.ws.root)
      }
    })
    for (const d of e2es) {
      this.ids.setScope(d.key)
      targets.set(d.key, this.ws.addDiagram(d.name, d.e2e!))
    }
    for (const d of bound.diagrams) {
      const diagram = targets.get(d.key) ?? (d.owner ? this.resources.get(d.owner)?.definition?.diagram : undefined)
      if (diagram) this.compileDiagram(d, diagram)
    }
  }
  private compileDiagram(d: BoundDiagram, diagram: Diagram): void {
    const nodeIds = new Map<string, string>()
    const resourceOf = new Map<string, string>()
    for (const node of d.nodes) this.addNode(d, diagram, node, nodeIds, resourceOf)
    for (const node of d.nodes) {
      if (node.kind !== 'frame') continue
      const frame = diagram.shape(nodeIds.get(node.name) ?? '')
      frame?.setMembers(node.members.flatMap((m) => nodeIds.get(m) ?? []))
    }
    const portNodes = this.addPortNodes(d)
    // An end-to-end diagram reads start to end, so its links are numbered in source order.
    for (const [i, link] of d.links.entries()) {
      const source = this.endpoint(link.source, 'source', nodeIds, resourceOf, portNodes, d.owner)
      const target = this.endpoint(link.target, 'target', nodeIds, resourceOf, portNodes, d.owner)
      if (!source || !target) continue
      this.ids.setScope(`link:${d.key}/${source.label}>${target.label}`)
      this.guard(link.range, () => {
        const made = diagram.addLink(source.nodeId, target.nodeId, source.handleId, target.handleId)
        const label = d.e2e ? `${i + 1}${link.label ? `. ${link.label}` : ''}` : link.label
        if (label) made.setName(label)
      })
    }
    for (const a of d.annotations) {
      const id = nodeIds.get(a.node)
      if (id) this.annotate(a.annotation, id, 'placement')
    }
  }
  private addNode(d: BoundDiagram, diagram: Diagram, node: BoundNode, nodeIds: Map<string, string>, resourceOf: Map<string, string>): void {
    if (node.kind === 'placement') {
      const resource = this.resources.get(node.resource)
      if (!resource) return
      this.ids.setScope(`place:${d.key}/${node.name}`)
      const placement = this.guard(node.range, () => diagram.addPlacement(resource.id, ORIGIN))
      if (!placement) return
      nodeIds.set(node.name, placement.id)
      resourceOf.set(node.name, node.resource)
      return
    }
    this.ids.setScope(`shape:${d.key}/${node.name}`)
    nodeIds.set(node.name, diagram.addShape(node.kind === 'frame' ? 'frame' : node.shape, node.label, ORIGIN).id)
  }
  // Inputs and outputs always get a node. Any other handle gets one only when a link inside the component uses it.
  private addPortNodes(d: BoundDiagram): Map<string, string> {
    const nodes = new Map<string, string>()
    const definition = d.owner ? this.resources.get(d.owner)?.definition : undefined
    if (!d.owner || !definition) return nodes
    const wanted: HandleRef[] = [...definition.inputs.map((p) => ({ role: 'input' as const, name: p.name })), ...definition.outputs.map((p) => ({ role: 'output' as const, name: p.name }))]
    for (const link of d.links) for (const e of [link.source, link.target]) if (e.kind === 'self') wanted.push(e.handle)
    for (const handle of wanted) {
      const key = `${handle.role}|${handle.name}`
      const portId = this.handleIds.get(`${d.owner}|${key}`)
      if (nodes.has(key) || !portId) continue
      this.ids.setScope(`pn:${d.owner}/${key}`)
      nodes.set(key, definition.addPortPlacements([{ portId, position: ORIGIN }])[0].id)
    }
    return nodes
  }
  private endpoint(
    e: Endpoint,
    role: 'source' | 'target',
    nodeIds: ReadonlyMap<string, string>,
    resourceOf: ReadonlyMap<string, string>,
    portNodes: ReadonlyMap<string, string>,
    owner: string | null,
  ): { nodeId: string; handleId: string; label: string } | null {
    const side = role === 'source' ? SOURCE_SIDE : TARGET_SIDE
    if (e.kind === 'self') {
      const nodeId = portNodes.get(`${e.handle.role}|${e.handle.name}`)
      return nodeId && owner ? { nodeId, handleId: side, label: `self.${e.handle.name}` } : null
    }
    const nodeId = nodeIds.get(e.node)
    if (!nodeId) return null
    if (!e.handle) return { nodeId, handleId: side, label: e.node }
    const handleId = this.handleIds.get(`${resourceOf.get(e.node)}|${e.handle.role}|${e.handle.name}`)
    return handleId ? { nodeId, handleId, label: `${e.node}.${e.handle.name}` } : null
  }
}
