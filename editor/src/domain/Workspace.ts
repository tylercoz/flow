import type { Annotation, AnnotationFilter, NewAnnotation } from './Annotation'
import { AnnotationStore } from './AnnotationStore'
import { Catalog } from './Catalog'
import { ChangeSignal } from './ChangeSignal'
import { ComponentDefinition } from './ComponentDefinition'
import type { ConfigEntry, NewConfigEntry } from './ConfigEntry'
import { ConfigEntryRules } from './ConfigEntryRules'
import type { DataType, TypeShape } from './DataType'
import { checkStructs } from './TypeShapeRules'
import { Diagram, type DiagramContext } from './Diagram'
import { reaches, type DiagramGraph } from './DiagramGraph'
import { DomainError } from './DomainError'
import { EditLock } from './EditLock'
import type { EnvironmentVariable } from './EnvironmentVariable'
import type { ExceptionType } from './ExceptionType'
import type { IdGenerator } from './IdGenerator'
import type { LogChannel } from './LogChannel'
import { usesType } from './TypeExpression'
import type { Link } from './Link'
import type { Position } from './NodeBounds'
import { Placement } from './Placement'
import type { NewPort } from './Port'
import { Resource } from './Resource'
import { MEMBER_KINDS, RESOURCE_KINDS, type ResourceKind } from './ResourceKinds'
import { ResourceTransformer, type TransformOptions } from './ResourceTransformer'
import { ResourceMembers } from './ResourceMembers'
import type { Shape } from './Shape'
import { ResourceRegistry } from './ResourceRegistry'
import type { ObservableStore } from './ObservableStore'
import type { Viewport } from './Viewport'
import { SCHEMA_VERSION, type Fragment, type NamedDiagramDto, type ProjectDto, type ResourceDto, type WorkspaceSnapshot } from './WorkspaceSnapshot'
import { remapComponents } from './SnapshotRemapper'
import { buildDiagram, buildLink, buildResource, buildShape, diagramToDto, resourceToDto, withFreshIds } from './WorkspaceSnapshotMapper'

export type ResourceImpact = {
  placements: number
  links: number
  // Only for a component: what its child Diagram holds. Nested Resources placed nowhere else are deleted too.
  contents?: { nodes: number; links: number }
}

const IMPORT_COLUMN_WIDTH = 200

// A top-level Diagram and its name. Component Levels are named by their component instead.
export type TopDiagram = { name: string; readonly diagram: Diagram }
export class Workspace implements ObservableStore {
  private readonly signal = new ChangeSignal()
  // Locked while a read-only view is open; every mutator of this Workspace's objects checks it first.
  readonly lock = new EditLock()
  // One context for every Diagram, so restored and new content share the id source, signal and cycle rule.
  private readonly ctx: DiagramContext
  private readonly _resources = new ResourceRegistry()
  private _diagrams: TopDiagram[]
  private _project: ProjectDto
  private readonly _types: Catalog<DataType>
  private readonly _exceptions: Catalog<ExceptionType>
  private readonly _logChannels: Catalog<LogChannel>
  private readonly _environmentVariables: Catalog<EnvironmentVariable>
  private readonly _annotations: AnnotationStore

  private constructor(
    ids: IdGenerator,
    project: ProjectDto,
    types: readonly DataType[],
    exceptions: readonly ExceptionType[],
    logChannels: readonly LogChannel[],
    environmentVariables: readonly EnvironmentVariable[],
    resources: readonly ResourceDto[],
    makeDiagrams: (ctx: DiagramContext) => TopDiagram[],
  ) {
    this._annotations = new AnnotationStore(ids)
    this.ctx = {
      ids,
      annotations: this._annotations,
      onChange: () => this.signal.notify(),
      lock: this.lock,
      resources: this._resources,
      wouldCreateCycle: (target, resourceId) => this.wouldCreateCycle(target, resourceId),
      pruneOrphans: () => this.pruneOrphans(),
    }
    this.loadResources(resources)
    this._diagrams = makeDiagrams(this.ctx)
    this._project = { ...project }
    this._types = new Catalog(ids, types)
    this._exceptions = new Catalog(ids, exceptions)
    this._logChannels = new Catalog(ids, logChannels)
    this._environmentVariables = new Catalog(ids, environmentVariables)
  }

  // Getters because replaceContent and load swap the tree; readers must not hold the old Diagrams.
  get diagrams(): readonly TopDiagram[] {
    return this._diagrams
  }
  // The Diagram shown on start and the fallback when the one being viewed is gone.
  get root(): Diagram {
    return this._diagrams[0].diagram
  }
  get project(): Readonly<ProjectDto> {
    return this._project
  }
  setProjectName(name: string): void {
    this.lock.assertEditable()
    this._project.name = name
    this.signal.notify()
  }
  setProjectDescription(description: string): void {
    this.lock.assertEditable()
    this._project.description = description
    this.signal.notify()
  }
  // Silent and outside History: a save is not an edit, so it must not become an undo step.
  stampSaved(at: string): void {
    this._project.updatedAt = at
  }
  addDiagram(name: string): Diagram {
    this.lock.assertEditable()
    const diagram = new Diagram(this.ctx.ids.next(), this.ctx)
    this._diagrams.push({ name, diagram })
    this.signal.notify()
    return diagram
  }
  renameDiagram(id: string, name: string): void {
    this.lock.assertEditable()
    this.topDiagram(id).name = name
    this.signal.notify()
  }
  // What removeDiagram will delete, so the UI can warn first.
  diagramImpact(id: string): { nodes: number; links: number } {
    const { diagram } = this.topDiagram(id)
    return { nodes: diagram.placements.length + diagram.shapes.length, links: diagram.links.length }
  }
  // Resources placed nowhere else are deleted with it, as when a component's contents go.
  removeDiagram(id: string): void {
    this.lock.assertEditable()
    const target = this.topDiagram(id)
    if (this._diagrams.length === 1) throw new DomainError('LAST_DIAGRAM', 'A project needs at least one diagram.')
    this._diagrams = this._diagrams.filter((d) => d !== target)
    target.diagram.placements.forEach((p) => this._annotations.removeTarget(p.id))
    this.pruneOrphans()
    this.signal.notify()
  }
  private topDiagram(id: string): TopDiagram {
    const found = this._diagrams.find((d) => d.diagram.id === id)
    if (!found) throw new DomainError('MISSING_DIAGRAM', 'The diagram no longer exists.')
    return found
  }
  toSnapshot(includeViewports = true): WorkspaceSnapshot {
    const entries = (c: Catalog) => c.all.map((e) => ({ id: e.id, name: e.name }))
    return {
      schemaVersion: SCHEMA_VERSION,
      project: { ...this._project },
      types: this._types.all.map((t) => ({ ...t, ...(t.values && { values: [...t.values] }), ...(t.fields && { fields: t.fields.map((f) => ({ ...f })) }) })),
      exceptions: entries(this._exceptions),
      logs: entries(this._logChannels),
      environmentVariables: entries(this._environmentVariables),
      resources: this._resources.all.map((r) => resourceToDto(r, includeViewports)),
      diagrams: this._diagrams.map((d): NamedDiagramDto => ({ name: d.name, diagram: diagramToDto(d.diagram, includeViewports) })),
      ...(this._annotations.all.length > 0 && { annotations: this._annotations.all.map((a) => ({ ...a })) }),
    }
  }
  // Viewport-free, deterministic string so equal content compares with ===.
  // Timestamps are blanked: a save changes them, and that must be neither an edit nor an undo step.
  capture(): string {
    const snapshot = this.toSnapshot(false)
    return JSON.stringify({ ...snapshot, project: { ...snapshot.project, createdAt: '', updatedAt: '' } })
  }
  // Keeps current viewports so undo does not move the canvas; only this class's own capture() output is accepted.
  replaceContent(snapshot: string): void {
    this.lock.assertEditable()
    const parsed = JSON.parse(snapshot) as WorkspaceSnapshot
    const viewports = new Map<string, Viewport>(this.allDiagrams().map((d) => [d.id, { ...d.viewport }]))
    this.apply(parsed, viewports)
    this._project.name = parsed.project.name
    this._project.description = parsed.project.description
    this.signal.notify()
  }
  // Replaces everything, including the stored viewports and timestamps; the caller resets History and Navigator.
  load(snapshot: WorkspaceSnapshot): void {
    this.lock.assertEditable()
    this.apply(snapshot)
    this._project = { ...snapshot.project }
    this.signal.notify()
  }
  private apply(s: WorkspaceSnapshot, viewports?: ReadonlyMap<string, Viewport>): void {
    this.loadResources(s.resources, viewports)
    this._diagrams = s.diagrams.map((d) => ({ name: d.name, diagram: buildDiagram(d.diagram, this.ctx, viewports) }))
    this._types.replace(s.types)
    this._exceptions.replace(s.exceptions)
    this._logChannels.replace(s.logs ?? [])
    this._environmentVariables.replace(s.environmentVariables)
    this._annotations.replace(s.annotations ?? [])
  }
  // Copies the chosen Placements and Shapes and the Links between them; Resources are never copied.
  copy(diagram: Diagram, nodeIds: ReadonlySet<string>): Fragment {
    const dto = diagramToDto(diagram, false)
    return {
      placements: dto.placements.filter((p) => nodeIds.has(p.id)),
      shapes: (dto.shapes ?? []).filter((s) => nodeIds.has(s.id)).map(({ members, ...s }) => {
        const kept = (members ?? []).filter((m) => nodeIds.has(m))
        return kept.length > 0 ? { ...s, members: kept } : s
      }),
      // A Link to a node outside the copy would dangle.
      links: dto.links.filter((l) => nodeIds.has(l.sourceId) && nodeIds.has(l.targetId)),
    }
  }
  // Node and Link ids are regenerated so a fragment can be pasted any number of times, in any Diagram.
  // Placements keep their resourceId and port ids: a paste never creates a Resource.
  paste(diagram: Diagram, fragment: Fragment, offset: Position): { placements: Placement[]; shapes: Shape[]; links: Link[] } {
    this.lock.assertEditable()
    // Checked before any change, so a rejected paste leaves no partial state.
    const resourceIds = new Set(fragment.placements.map((p) => p.resourceId))
    for (const id of resourceIds) {
      if (!this._resources.get(id)) throw new DomainError('MISSING_RESOURCE', 'A pasted item uses a resource that no longer exists.')
    }
    for (const id of resourceIds) {
      if (this.wouldCreateCycle(diagram, id)) throw new DomainError('REFERENCE_CYCLE', 'A pasted component would contain itself.')
    }
    const fresh = withFreshIds(fragment, this.ctx.ids)
    const shift = (p: Position): Position => ({ x: p.x + offset.x, y: p.y + offset.y })
    const placements = fresh.placements.map((p) => new Placement(p.id, p.resourceId, shift(p.position), this.ctx.onChange, p.size, this.lock))
    const shapes = fresh.shapes.map((s) => buildShape({ ...s, position: shift(s.position) }, this.ctx))
    // Bend points are absolute, so they shift with the nodes or the pasted Link would stay anchored to the old spot.
    const links = fresh.links.map((l) => buildLink({ ...l, waypoints: l.waypoints?.map(shift) }, this.ctx))
    diagram.addAll(placements, links, shapes)
    return { placements, shapes, links }
  }
  // Moves Placements into a component's own Level, keeping their layout and the Links between them. Links to
  // Placements left behind are dropped, since a Link cannot cross Levels. The Resources are kept, not recreated.
  // A rejected move (the component contains itself) changes nothing, because paste validates before mutating.
  moveIntoComponent(from: Diagram, nodeIds: ReadonlySet<string>, componentPlacementId: string, origin: Position): Placement[] {
    this.lock.assertEditable()
    const inner = from.resourceOf(componentPlacementId)?.definition?.diagram
    if (!inner) throw new DomainError('INVALID_RESOURCE', 'Placements can only be moved into a component.')
    // A component dropped on itself has nowhere to go, so it stays where it is.
    const moving = new Set([...nodeIds].filter((id) => id !== componentPlacementId))
    return this.relocate(from, inner, moving, origin).moved
  }
  // Moves nodes between two Levels as copy, paste, delete. Links with one end outside the moved set cannot cross
  // Levels and are dropped. Paste validates (missing Resource, reference cycle) before anything changes and runs
  // before the removal, so a rejected relocate leaves both Levels untouched and the Resources stay placed.
  relocate(from: Diagram, to: Diagram, nodeIds: ReadonlySet<string>, origin: Position): { moved: Placement[]; droppedLinks: number } {
    this.lock.assertEditable()
    const moving = new Set([...nodeIds].filter((id) => from.placement(id) || from.shape(id)))
    if (moving.size === 0) return { moved: [], droppedLinks: 0 }
    const droppedLinks = from.links.filter((l) => moving.has(l.sourceId) !== moving.has(l.targetId)).length
    const fragment = this.copy(from, moving)
    const nodes = [...fragment.placements, ...fragment.shapes]
    const left = Math.min(...nodes.map((n) => n.position.x))
    const top = Math.min(...nodes.map((n) => n.position.y))
    const { placements } = this.paste(to, fragment, { x: origin.x - left, y: origin.y - top })
    moving.forEach((id) => (from.shape(id) ? from.removeShape(id) : from.removePlacement(id)))
    return { moved: placements, droppedLinks }
  }
  // Copies components of another project's snapshot, with everything they need, under new ids. Every id is checked
  // before the first change. The chosen components are placed in `into` in a row from `origin`, because an
  // unplaced Resource would be pruned. One notification, so History records a single undo step.
  importComponents(snapshot: WorkspaceSnapshot, componentIds: readonly string[], into: Diagram, origin: Position): Resource[] {
    this.lock.assertEditable()
    const source = new Map(snapshot.resources.map((r) => [r.id, r]))
    if (componentIds.some((id) => source.get(id)?.kind !== 'component')) {
      throw new DomainError('INVALID_RESOURCE', 'Only components of the project file can be imported.')
    }
    const copy = remapComponents(snapshot, componentIds, this.ctx.ids, {
      types: this._types.all,
      exceptions: this._exceptions.all,
      logs: this._logChannels.all,
      environmentVariables: this._environmentVariables.all,
    })
    this._types.replace([...this._types.all, ...copy.types])
    this._exceptions.replace([...this._exceptions.all, ...copy.exceptions])
    this._logChannels.replace([...this._logChannels.all, ...copy.logs])
    this._environmentVariables.replace([...this._environmentVariables.all, ...copy.environmentVariables])
    const added = copy.resources.map((dto) => buildResource(dto, this.ctx))
    added.forEach((r) => this._resources.add(r))
    added.forEach((r) => r.definition?.syncConfigurationPorts())
    const placements = copy.topIds.map((id, i) => new Placement(this.ctx.ids.next(), id, { x: origin.x + i * IMPORT_COLUMN_WIDTH, y: origin.y }, this.ctx.onChange, undefined, this.lock))
    into.addAll(placements, [])
    return copy.topIds.map((id) => this._resources.get(id)!)
  }
  get types(): readonly DataType[] {
    return this._types.all
  }
  addType(name: string): DataType {
    this.lock.assertEditable()
    return this.commit(this._types.add(name))
  }
  renameType(id: string, name: string): void {
    this.lock.assertEditable()
    this.commit(this._types.rename(id, name))
  }
  // Validates the whole new state before storing it, so a rejected shape leaves the types unchanged.
  setTypeShape(id: string, shape: TypeShape): void {
    this.lock.assertEditable()
    if (!this._types.has(id)) throw new DomainError('UNKNOWN_TYPE', 'The data type does not exist.')
    shape.fields.forEach((f) => this.requireType(f.typeId))
    const next: DataType = {
      id,
      name: this._types.all.find((t) => t.id === id)?.name ?? '',
      ...(shape.kind !== 'primitive' && { kind: shape.kind }),
      ...(shape.kind === 'enum' && shape.values.length > 0 && { values: [...shape.values] }),
      ...(shape.kind === 'struct' && shape.fields.length > 0 && { fields: shape.fields.map((f) => ({ ...f })) }),
    }
    const types = this._types.all.map((t) => (t.id === id ? next : t))
    const cycle = checkStructs(types)
    if (cycle) throw cycle
    this.commit(this._types.replace(types))
  }
  // Refuses instead of untyping ports, so a stray click cannot silently discard type information.
  removeType(id: string): void {
    this.lock.assertEditable()
    const usedByField = this._types.all.some((t) => t.id !== id && t.fields?.some((f) => f.typeId === id))
    if (usedByField || this.isTypeInUse(id)) throw new DomainError('TYPE_IN_USE', 'This type is used by a port, resource or struct.')
    this.commit(this._types.remove(id))
  }
  // Catalogs are silent, so each public operation notifies exactly once here.
  private commit<T>(result: T): T {
    this.signal.notify()
    return result
  }
  private isTypeInUse(id: string): boolean {
    const uses = ({ inputs, outputs, localVariables }: ComponentDefinition) =>
      [...inputs, ...outputs].some((p) => usesType(p, id)) || localVariables.some((v) => usesType({ typeIds: v.typeIds ?? [] }, id))
    const usedByEntry = (r: Resource) => !!r.entries?.some((e) => usesType(e, id))
    return this._resources.all.some((r) => r.typeId === id || usedByEntry(r)) || this.definitions().some(uses)
  }

  get resources(): ResourceRegistry {
    return this._resources
  }
  // Validates before mutating; the Resource and its Placement share one notification, so creation is one undo step.
  createPlacedResource(diagram: Diagram, spec: { kind: ResourceKind; name: string; typeId?: string }, position: Position): Placement {
    this.lock.assertEditable()
    let typeId: string | null = null
    if (RESOURCE_KINDS[spec.kind].typed) {
      if (this._types.all.length === 0) throw new DomainError('NO_TYPES', 'Add a Data Type first.')
      if (spec.typeId === undefined) throw new DomainError('TYPE_REQUIRED', 'Choose a Data Type.')
      this.requireType(spec.typeId)
      typeId = spec.typeId
    }
    const definition =
      spec.kind === 'component'
        ? new ComponentDefinition(new Diagram(this.ctx.ids.next(), this.ctx), this.ctx.onChange, this.ctx.ids, {}, this.lock, this._resources)
        : null
    const resource = new Resource(this.ctx.ids.next(), spec.kind, spec.name, typeId, definition, this.ctx.onChange, null, null, [], this.lock)
    this._resources.add(resource)
    // A new Resource's Diagram is unreachable, so this cannot throw REFERENCE_CYCLE.
    return diagram.addPlacement(resource.id, position)
  }
  // Replaces the whole list, like setPorts. Entry ids are kept so the Inspector rows keep their identity while typing.
  setConfigEntries(resourceId: string, entries: readonly NewConfigEntry[]): void {
    this.lock.assertEditable()
    const resource = this._resources.get(resourceId)
    if (!resource) throw new DomainError('MISSING_RESOURCE', 'The resource no longer exists.')
    entries.forEach((e) => e.typeIds.forEach((t) => this.requireType(t)))
    entries.forEach((e) => {
      ConfigEntryRules.check(e, resource.format ?? '')
      if (e.definesEnvVariableId !== undefined && !this._environmentVariables.all.some((v) => v.id === e.definesEnvVariableId)) {
        throw new DomainError('INVALID_CONFIG_ENTRY', 'The environment variable no longer exists.')
      }
    })
    const next: ConfigEntry[] = entries.map((e) => ({ ...e, id: e.id ?? this.ctx.ids.next() }))
    resource.setEntries(next)
    // One notification, so History records a single undo step.
    this.definitions().filter((c) => c.configurationIds.includes(resourceId)).forEach((c) => c.syncConfigurationPorts())
    this.signal.notify()
  }
  // Prunes Links on removed ports in every Diagram holding a Placement of the Resource; one notification via the definition.
  setPorts(resourceId: string, field: 'inputs' | 'outputs', ports: readonly NewPort[]): void {
    this.lock.assertEditable()
    const resource = this._resources.get(resourceId)
    if (!resource) throw new DomainError('MISSING_RESOURCE', 'The resource no longer exists.')
    if (!resource.definition) throw new DomainError('INVALID_RESOURCE', 'Only a component has ports.')
    const next = ports.map((p) => ({ ...p, id: p.id ?? this.ctx.ids.next() }))
    const kept = new Set(next.map((p) => p.id))
    this.allDiagrams().forEach((d) => d.dropLinksOnPorts(resourceId, field, kept))
    resource.definition.setPorts(field, next)
  }
  // Every Diagram: the root plus the child Diagram of each component Resource, placed or not.
  allDiagrams(): Diagram[] {
    return [...this._diagrams.map((d) => d.diagram), ...this.definitions().map((d) => d.diagram)]
  }
  // Placements of one Resource across every Diagram.
  placementCount(resourceId: string): number {
    return this.allDiagrams().reduce((sum, d) => sum + d.countPlacementsOf(resourceId).placements, 0)
  }
  componentResources(): readonly Resource[] {
    return this._resources.byKind('component')
  }
  diagramGraph(): DiagramGraph {
    const graph = new Map<string, string[]>()
    for (const d of this.allDiagrams()) {
      const children = d.placements.flatMap((p) => {
        const child = this._resources.get(p.resourceId)?.definition?.diagram
        return child ? [child.id] : []
      })
      graph.set(d.id, children)
    }
    return graph
  }
  // Placing R in `target` adds the edge target -> R.diagram; it closes a cycle when R.diagram already reaches target.
  wouldCreateCycle(target: Diagram, resourceId: string): boolean {
    const child = this._resources.get(resourceId)?.definition?.diagram
    return !!child && reaches(this.diagramGraph(), child.id, target.id)
  }
  private definitions(): ComponentDefinition[] {
    return this.componentResources().flatMap((r) => (r.definition ? [r.definition] : []))
  }
  setResourceType(id: string, typeId: string): void {
    this.lock.assertEditable()
    const resource = this._resources.get(id)
    if (!resource) throw new DomainError('MISSING_RESOURCE', 'The resource no longer exists.')
    this.requireType(typeId)
    resource.setType(typeId)
  }
  // What removeResource will delete, across every Diagram, so the UI can warn first.
  resourceImpact(id: string): ResourceImpact {
    const resource = this._resources.get(id)
    if (!resource) throw new DomainError('MISSING_RESOURCE', 'The resource no longer exists.')
    const impact: ResourceImpact = this.allDiagrams().reduce(
      (sum, d) => {
        const n = d.countPlacementsOf(id)
        return { placements: sum.placements + n.placements, links: sum.links + n.links }
      },
      { placements: 0, links: 0 },
    )
    const inner = resource.definition?.diagram
    return inner ? { ...impact, contents: { nodes: inner.placements.length + inner.shapes.length, links: inner.links.length } } : impact
  }
  // Replaces the whole list. Validates before mutating; one notification, so History records a single undo step.
  setMembers(resourceId: string, ids: readonly string[]): void {
    this.lock.assertEditable()
    const resource = this._resources.get(resourceId)
    if (!resource) throw new DomainError('MISSING_RESOURCE', 'The resource no longer exists.')
    const unique = ResourceMembers.dedupe(ids)
    ResourceMembers.check(resourceId, resource.kind, unique, (id) => this._resources.get(id))
    resource.setMembers(unique)
    this.signal.notify()
  }
  // Swaps in a new Resource of the same id, so Placements, positions and Annotations stay. Every rejection happens
  // before the first change; one notification, so History records a single undo step.
  transformResource(id: string, newKind: ResourceKind, options: TransformOptions = {}): void {
    this.lock.assertEditable()
    const resource = this._resources.get(id)
    if (!resource) throw new DomainError('MISSING_RESOURCE', 'The resource no longer exists.')
    const kindOf = (m: string) => this._resources.get(m)?.kind
    ResourceTransformer.plan(resource, newKind, this.allDiagrams(), kindOf, options)
    if (options.typeId !== undefined) this.requireType(options.typeId)
    const next = ResourceTransformer.build(resource, newKind, options, kindOf, this.ctx.onChange, this.lock)
    const invalid = ResourceTransformer.invalidLinks(id, newKind, this.allDiagrams())
    this._resources.replace(next)
    invalid.forEach(({ diagram, links }) => diagram.dropLinks(links))
    // A container cannot keep a member its kind may not hold, e.g. a database in a directory.
    this._resources.all.forEach((r) => {
      if (r.members?.includes(id) && !MEMBER_KINDS[r.kind]?.includes(newKind)) r.setMembers(r.members.filter((m) => m !== id))
    })
    if (resource.kind === 'configuration' && newKind !== 'configuration') this.definitions().forEach((c) => c.dropConfiguration(id))
    this.signal.notify()
  }
  // Cascade Delete in one notification, so History records a single undo step.
  removeResource(id: string): void {
    this.lock.assertEditable()
    if (!this._resources.get(id)) throw new DomainError('MISSING_RESOURCE', 'The resource no longer exists.')
    this.allDiagrams().forEach((d) => d.dropPlacementsOf(id))
    this.removeFromRegistry(id)
    this.pruneOrphans()
    this.signal.notify()
  }
  // Repeats because removing a component also removes its child Diagram, which can orphan the Resources placed in it.
  private pruneOrphans(): void {
    for (;;) {
      const placed = new Set(this.allDiagrams().flatMap((d) => d.placements.map((p) => p.resourceId)))
      const orphans = this._resources.all.filter((r) => !placed.has(r.id))
      if (orphans.length === 0) return
      orphans.forEach((r) => this.removeFromRegistry(r.id))
    }
  }
  // A component cannot keep pointing at a configuration Resource that no longer exists.
  private removeFromRegistry(id: string): void {
    this._annotations.removeTarget(id)
    // The child Diagram goes with the component, so its Placements' Annotations do too.
    this._resources.get(id)?.definition?.diagram.placements.forEach((p) => this._annotations.removeTarget(p.id))
    this._resources.remove(id)
    this.definitions().forEach((c) => c.dropConfiguration(id))
    // Silent: the caller's single notification covers it, so the member goes in the same undo step.
    this._resources.all.forEach((r) => {
      if (r.members?.includes(id)) r.setMembers(r.members.filter((m) => m !== id))
    })
  }
  private requireType(typeId: string): void {
    if (!this._types.has(typeId)) throw new DomainError('UNKNOWN_TYPE', 'The data type does not exist.')
  }
  // The registry instance is shared with the DiagramContext, so it is refilled in place.
  private loadResources(dtos: readonly ResourceDto[], viewports?: ReadonlyMap<string, Viewport>): void {
    this._resources.all.slice().forEach((r) => this._resources.remove(r.id))
    dtos.forEach((r) => this._resources.add(buildResource(r, this.ctx, viewports)))
    // Drops nodes whose configuration entry no longer exists.
    this.definitions().forEach((c) => c.syncConfigurationPorts())
  }

  get annotations(): readonly Annotation[] {
    return this._annotations.all
  }
  addAnnotation(spec: NewAnnotation): Annotation {
    this.lock.assertEditable()
    if (!this.targetExists(spec.targetId, spec.targetKind)) throw new DomainError('MISSING_TARGET', 'The annotated item no longer exists.')
    return this.commit(this._annotations.add(spec))
  }
  updateAnnotation(id: string, patch: Partial<Pick<Annotation, 'kind' | 'text' | 'status'>>): void {
    this.lock.assertEditable()
    this.requireAnnotation(id)
    this.commit(this._annotations.update(id, patch))
  }
  removeAnnotation(id: string): void {
    this.lock.assertEditable()
    this.requireAnnotation(id)
    this.commit(this._annotations.remove(id))
  }
  filterAnnotations(filter: AnnotationFilter): readonly Annotation[] {
    return this._annotations.filter(filter)
  }
  private requireAnnotation(id: string): void {
    if (!this._annotations.all.some((a) => a.id === id)) throw new DomainError('MISSING_ANNOTATION', 'The annotation no longer exists.')
  }
  private targetExists(id: string, kind: Annotation['targetKind']): boolean {
    return kind === 'resource' ? !!this._resources.get(id) : this.allDiagrams().some((d) => d.placement(id))
  }

  get exceptions(): readonly ExceptionType[] {
    return this._exceptions.all
  }
  addException(name: string): ExceptionType {
    this.lock.assertEditable()
    return this.commit(this._exceptions.add(name))
  }
  renameException(id: string, name: string): void {
    this.lock.assertEditable()
    this.commit(this._exceptions.rename(id, name))
  }
  // How many Components can return this exception, so the UI can warn before removal.
  exceptionUsage(id: string): number {
    return this.definitions().filter((c) => c.exceptionIds.includes(id)).length
  }
  // Removes the exception from every component in one notification, so History records a single undo step.
  removeException(id: string): void {
    this.lock.assertEditable()
    this.definitions().forEach((c) => c.dropException(id))
    this.commit(this._exceptions.remove(id))
  }
  get logChannels(): readonly LogChannel[] {
    return this._logChannels.all
  }
  addLogChannel(name: string): LogChannel {
    this.lock.assertEditable()
    return this.commit(this._logChannels.add(name))
  }
  renameLogChannel(id: string, name: string): void {
    this.lock.assertEditable()
    this.commit(this._logChannels.rename(id, name))
  }
  // How many Components write to this channel, so the UI can warn before removal.
  logChannelUsage(id: string): number {
    return this.definitions().filter((c) => c.logIds.includes(id)).length
  }
  // Drops the channel, its Links and port nodes in one notification, so History records a single undo step.
  removeLogChannel(id: string): void {
    this.lock.assertEditable()
    this.definitions().forEach((c) => c.dropLog(id))
    this.commit(this._logChannels.remove(id))
  }
  get environmentVariables(): readonly EnvironmentVariable[] {
    return this._environmentVariables.all
  }
  addEnvironmentVariable(name: string): EnvironmentVariable {
    this.lock.assertEditable()
    return this.commit(this._environmentVariables.add(name))
  }
  renameEnvironmentVariable(id: string, name: string): void {
    this.lock.assertEditable()
    this.commit(this._environmentVariables.rename(id, name))
  }
  // How many Components rely on this variable, so the UI can warn before removal.
  environmentVariableUsage(id: string): number {
    return this.definitions().filter((c) => c.environmentVariableIds.includes(id)).length
  }
  // Removes the variable from every component in one notification, so History records a single undo step.
  removeEnvironmentVariable(id: string): void {
    this.lock.assertEditable()
    this.definitions().forEach((c) => c.dropEnvironmentVariable(id))
    this.commit(this._environmentVariables.remove(id))
  }

  subscribe = this.signal.subscribe
  getVersion = this.signal.getVersion

  static empty(ids: IdGenerator, now: () => string = () => new Date().toISOString()): Workspace {
    const defaults = ['number', 'string', 'boolean'].map((name) => ({ id: ids.next(), name }))
    const created = now()
    const project = { name: 'Untitled project', description: '', createdAt: created, updatedAt: created }
    return new Workspace(ids, project, defaults, [], [], [], [], (ctx) => [{ name: 'Diagram 1', diagram: new Diagram(ids.next(), ctx) }])
  }

  // Expects a snapshot already validated by WorkspaceSerializer.
  static restore(snapshot: WorkspaceSnapshot, ids: IdGenerator): Workspace {
    const workspace = new Workspace(ids, snapshot.project, snapshot.types, snapshot.exceptions, snapshot.logs ?? [], snapshot.environmentVariables, snapshot.resources, (ctx) =>
      snapshot.diagrams.map((d) => ({ name: d.name, diagram: buildDiagram(d.diagram, ctx) })),
    )
    workspace._annotations.replace(snapshot.annotations ?? [])
    return workspace
  }
}
