import type { ConfigEntry } from '../domain/ConfigEntry'
import type { DataType } from '../domain/DataType'
import type { EnvironmentVariable } from '../domain/EnvironmentVariable'
import type { ExceptionType } from '../domain/ExceptionType'
import type { LocalVariable } from '../domain/LocalVariable'
import { findCycle } from '../domain/DiagramGraph'
import { checkLink } from '../domain/LinkRules'
import { portNodeHandleIds, type Port, type PortRole } from '../domain/Port'
import { handleIds, hasFormat, isResourceKind, kindInvariantError, SIDE_PORTS } from '../domain/ResourceKinds'
import { isShapeKind } from '../domain/Shape'
import type { Workspace } from '../domain/Workspace'
import type { ComponentDto, DiagramDto, LinkDto, PlacementDto, PortPlacementDto, ProjectDto, ResourceDto, ShapeDto, WorkspaceSnapshot } from '../domain/WorkspaceSnapshot'
import { PersistenceError } from './PersistenceError'

type Obj = Record<string, unknown>
// The handle ids a Resource offers on each Link end, resolved once per Resource.
type End = { source: readonly string[]; target: readonly string[] }

export class WorkspaceSerializer {
  serialize(workspace: Workspace): WorkspaceSnapshot {
    return workspace.toSnapshot()
  }

  // Validates and copies only known fields, so stored extras never reach the domain.
  deserialize(raw: unknown): WorkspaceSnapshot {
    const obj = asObject(raw, 'workspace')
    if (obj.schemaVersion !== 17 && obj.schemaVersion !== 16) {
      throw new PersistenceError(`Unsupported schemaVersion: ${String(obj.schemaVersion)}`)
    }
    if (obj.schemaVersion === 16) hideUnlinkedPortNodes(obj)
    const types = asArray(obj.types, 'types').map((t, i) => parseType(t, `types[${i}]`))
    const exceptions = asArray(obj.exceptions, 'exceptions').map((e, i) => parseType(e, `exceptions[${i}]`))
    const environmentVariables = asArray(obj.environmentVariables, 'environmentVariables').map((v, i) =>
      parseType(v, `environmentVariables[${i}]`),
    )
    const typeIds = new Set(types.map((t) => t.id))
    // First pass: Diagrams may place Resources defined later in the list, so their link ends come before any Diagram.
    const entryIds = configurationEntryIds(obj.resources)
    const headers = asArray(obj.resources, 'resources').map((r, i) => parseHeader(r, `resources[${i}]`, typeIds, entryIds))
    const resourceEnds = new Map<string, End>()
    for (const h of headers) {
      if (resourceEnds.has(h.id)) throw new PersistenceError(`Duplicate resource id ${h.id}`)
      const ports = h.component
      resourceEnds.set(h.id, { source: handleIds(h.kind, ports, 'source'), target: handleIds(h.kind, ports, 'target') })
    }
    const resources: ResourceDto[] = headers.map((h) => ({
      id: h.id,
      kind: h.kind,
      name: h.name,
      typeId: h.typeId,
      ...(h.remote !== undefined && { remote: h.remote }),
      ...(h.format !== undefined && { format: h.format }),
      ...(h.entries !== undefined && { entries: h.entries }),
      component: h.component && {
        inputs: h.component.inputs,
        outputs: h.component.outputs,
        portNodes: h.component.portNodes,
        notes: h.component.notes,
        exceptionIds: h.component.exceptionIds,
        environmentVariableIds: h.component.environmentVariableIds,
        configurationIds: h.component.configurationIds,
        localVariables: h.component.localVariables,
        diagram: parseDiagram(h.component.rawDiagram, `resources[${h.id}].diagram`, resourceEnds, portEnds(h.component, entryIds)),
      },
    }))
    // The root belongs to no component, so no port id is a node there.
    const diagrams = asArray(obj.diagrams, 'diagrams').map((d, i) => {
      const o = asObject(d, `diagrams[${i}]`)
      return { name: asString(o.name, `diagrams[${i}].name`), diagram: parseDiagram(o.diagram, `diagrams[${i}].diagram`, resourceEnds, new Map()) }
    })
    if (diagrams.length === 0) throw new PersistenceError('A project needs at least one diagram')
    const diagramIds = new Set<string>()
    for (const { diagram } of diagrams) {
      if (diagramIds.has(diagram.id)) throw new PersistenceError(`Duplicate diagram id ${diagram.id}`)
      diagramIds.add(diagram.id)
    }
    assertNoCycle(diagrams.map((d) => d.diagram), resources)
    assertTypesExist(resources, typeIds)
    assertExceptionsExist(resources, new Set(exceptions.map((e) => e.id)))
    assertEnvironmentVariablesExist(resources, new Set(environmentVariables.map((v) => v.id)))
    assertConfigurationsExist(resources)
    return { schemaVersion: 17, project: parseProject(obj.project), types, exceptions, environmentVariables, resources, diagrams }
  }
}

function malformed(path: string): PersistenceError {
  return new PersistenceError(`Malformed workspace data at ${path}`)
}

function asObject(v: unknown, path: string): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw malformed(path)
  return v as Obj
}

function asArray(v: unknown, path: string): unknown[] {
  if (!Array.isArray(v)) throw malformed(path)
  return v
}

function asString(v: unknown, path: string): string {
  if (typeof v !== 'string') throw malformed(path)
  return v
}

function asNumber(v: unknown, path: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw malformed(path)
  return v
}

// DataType, ExceptionType, EnvironmentVariable and LocalVariable have the same shape.
function parseType(v: unknown, path: string): DataType & ExceptionType & EnvironmentVariable & LocalVariable {
  const o = asObject(v, path)
  return { id: asString(o.id, `${path}.id`), name: asString(o.name, `${path}.name`) }
}
function parseProject(v: unknown): ProjectDto {
  const o = asObject(v, 'project')
  return {
    name: asString(o.name, 'project.name'),
    description: asString(o.description, 'project.description'),
    createdAt: asString(o.createdAt, 'project.createdAt'),
    updatedAt: asString(o.updatedAt, 'project.updatedAt'),
  }
}
function parsePort(v: unknown, path: string): Port {
  const o = asObject(v, path)
  return {
    id: asString(o.id, `${path}.id`),
    name: asString(o.name, `${path}.name`),
    typeId: o.typeId === null ? null : asString(o.typeId, `${path}.typeId`),
    ...(asFlag(o.multiple, `${path}.multiple`) && { multiple: true }),
    ...(asFlag(o.optional, `${path}.optional`) && { optional: true }),
  }
}
// Absent means false, so older saves load.
function asFlag(v: unknown, path: string): boolean {
  if (v === undefined) return false
  if (typeof v !== 'boolean') throw malformed(path)
  return v
}
// A port naming a missing type could never be shown or fixed, so reject it at load.
function assertTypesExist(resources: readonly ResourceDto[], typeIds: ReadonlySet<string>): void {
  for (const { component } of resources) {
    for (const p of component ? [...component.inputs, ...component.outputs] : []) {
      if (p.typeId !== null && !typeIds.has(p.typeId)) throw new PersistenceError(`Port uses unknown type ${p.typeId}`)
    }
  }
}
// Same reasoning as for types: a dangling exception id could never be shown or fixed.
function assertExceptionsExist(resources: readonly ResourceDto[], exceptionIds: ReadonlySet<string>): void {
  for (const r of resources) {
    const missing = r.component?.exceptionIds.find((id) => !exceptionIds.has(id))
    if (missing !== undefined) throw new PersistenceError(`Component uses unknown exception ${missing}`)
  }
}
// Same reasoning again: a dangling environment variable id could never be shown or fixed.
function assertEnvironmentVariablesExist(resources: readonly ResourceDto[], variableIds: ReadonlySet<string>): void {
  for (const r of resources) {
    const missing = r.component?.environmentVariableIds.find((id) => !variableIds.has(id))
    if (missing !== undefined) throw new PersistenceError(`Component uses unknown environment variable ${missing}`)
  }
}
// Same reasoning again: a configuration id that is missing, or names another kind, could never be shown or fixed.
function assertConfigurationsExist(resources: readonly ResourceDto[]): void {
  const configurationIds = new Set(resources.filter((r) => r.kind === 'configuration').map((r) => r.id))
  for (const r of resources) {
    const missing = r.component?.configurationIds?.find((id) => !configurationIds.has(id))
    if (missing !== undefined) throw new PersistenceError(`Component uses unknown configuration ${missing}`)
  }
}
// A cycle of component Resources would make the model infinite, so reject it at load.
function assertNoCycle(roots: readonly DiagramDto[], resources: readonly ResourceDto[]): void {
  const childOf = new Map<string, string>()
  const ownerOf = new Map<string, string>()
  const diagrams = [...roots]
  for (const r of resources) {
    if (!r.component) continue
    childOf.set(r.id, r.component.diagram.id)
    ownerOf.set(r.component.diagram.id, r.id)
    diagrams.push(r.component.diagram)
  }
  const graph = new Map<string, string[]>()
  for (const d of diagrams) {
    const edges = d.placements.flatMap((p) => childOf.get(p.resourceId) ?? [])
    graph.set(d.id, [...(graph.get(d.id) ?? []), ...edges])
  }
  const onCycle = findCycle(graph)
  if (onCycle !== undefined) {
    throw new PersistenceError(`Component ${ownerOf.get(onCycle) ?? onCycle} contains itself`)
  }
}
function parsePorts(o: Obj, key: string, path: string): Port[] {
  return asArray(o[key], `${path}.${key}`).map((p, i) => parsePort(p, `${path}.${key}[${i}]`))
}

// A Resource with its child Diagram still unparsed, which needs every Resource's shape first.
type ResourceHeader = Omit<ResourceDto, 'component'> & {
  component: (Omit<ComponentDto, 'diagram'> & { rawDiagram: unknown }) | null
}

// Configuration id -> its entry ids, read ahead of the full parse because a component's port nodes can show another Resource's entries.
// Lenient on purpose: a malformed configuration is reported by its own parse.
function configurationEntryIds(resources: unknown): Map<string, string[]> {
  const found = new Map<string, string[]>()
  if (!Array.isArray(resources)) return found
  for (const r of resources as unknown[]) {
    if (typeof r !== 'object' || r === null) continue
    const { id, kind, entries } = r as Obj
    if (typeof id !== 'string' || kind !== 'configuration' || !Array.isArray(entries)) continue
    found.set(id, (entries as unknown[]).flatMap((e) => (typeof e === 'object' && e !== null && typeof (e as Obj).id === 'string' ? [(e as Obj).id as string] : [])))
  }
  return found
}
// Entry ids of the configurations a component lists.
function listedEntryIds(configurationIds: readonly string[], entryIds: ReadonlyMap<string, string[]>): string[] {
  return configurationIds.flatMap((id) => entryIds.get(id) ?? [])
}
function parseHeader(v: unknown, path: string, typeIds: ReadonlySet<string>, entryIds: ReadonlyMap<string, string[]>): ResourceHeader {
  const o = asObject(v, path)
  const kind = o.kind
  if (!isResourceKind(kind)) throw malformed(`${path}.kind`)
  const typeId = o.typeId === null ? null : asString(o.typeId, `${path}.typeId`)
  const id = asString(o.id, `${path}.id`)
  // Same rule as the Resource constructor, so stored data cannot hold a Resource the domain would refuse.
  const invalid = kindInvariantError(kind, typeId, o.component !== null)
  if (invalid) throw new PersistenceError(`Resource ${id}: ${invalid}`)
  if (typeId !== null && !typeIds.has(typeId)) throw new PersistenceError(`Resource uses unknown type ${typeId}`)
  // A remote on any other kind would be silently dropped on load, so refuse it.
  if (o.remote !== undefined && kind !== 'repository') throw new PersistenceError(`Resource ${id}: A ${kind} resource cannot have a remote.`)
  const remote = o.remote === undefined ? undefined : asString(o.remote, `${path}.remote`)
  if (o.format !== undefined && !hasFormat(kind)) throw new PersistenceError(`Resource ${id}: A ${kind} resource cannot have a format.`)
  const format = o.format === undefined ? undefined : asString(o.format, `${path}.format`)
  if (o.entries !== undefined && kind !== 'configuration') throw new PersistenceError(`Resource ${id}: A ${kind} resource cannot have entries.`)
  const entries = o.entries === undefined ? undefined : asArray(o.entries, `${path}.entries`).map((e, i) => parseEntry(e, `${path}.entries[${i}]`, typeIds))
  let component: ResourceHeader['component'] = null
  if (o.component !== null) {
    const c = asObject(o.component, `${path}.component`)
    component = {
      inputs: parsePorts(c, 'inputs', `${path}.component`),
      outputs: parsePorts(c, 'outputs', `${path}.component`),
      portNodes: parsePortNodes(c, `${path}.component`, entryIds),
      notes: asString(c.notes, `${path}.component.notes`),
      exceptionIds: asArray(c.exceptionIds, `${path}.component.exceptionIds`).map((e, i) => asString(e, `${path}.component.exceptionIds[${i}]`)),
      environmentVariableIds: parseEnvironmentVariableIds(c, `${path}.component`),
      configurationIds: parseConfigurationIds(c, `${path}.component`),
      localVariables: parseLocalVariables(c, `${path}.component`),
      rawDiagram: c.diagram,
    }
  }
  return { id, kind, name: asString(o.name, `${path}.name`), typeId, ...(remote !== undefined && { remote }), ...(format !== undefined && { format }), ...(entries !== undefined && { entries }), component }
}

function parsePlacement(v: unknown, path: string, resourceEnds: ReadonlyMap<string, End>): PlacementDto {
  const o = asObject(v, path)
  const pos = asObject(o.position, `${path}.position`)
  const size = o.size === undefined ? undefined : asObject(o.size, `${path}.size`)
  const resourceId = asString(o.resourceId, `${path}.resourceId`)
  const id = asString(o.id, `${path}.id`)
  if (!resourceEnds.has(resourceId)) throw new PersistenceError(`Placement ${id} uses unknown resource ${resourceId}`)
  return {
    id,
    resourceId,
    position: { x: asNumber(pos.x, `${path}.position.x`), y: asNumber(pos.y, `${path}.position.y`) },
    ...(size && { size: { width: asNumber(size.width, `${path}.size.width`), height: asNumber(size.height, `${path}.size.height`) } }),
  }
}

function parseEntry(v: unknown, path: string, typeIds: ReadonlySet<string>): ConfigEntry {
  const o = asObject(v, path)
  const typeId = o.typeId === null ? null : asString(o.typeId, `${path}.typeId`)
  if (typeId !== null && !typeIds.has(typeId)) throw new PersistenceError(`Entry uses unknown type ${typeId}`)
  return { id: asString(o.id, `${path}.id`), key: asString(o.key, `${path}.key`), value: asString(o.value, `${path}.value`), typeId, note: asString(o.note, `${path}.note`) }
}
function parseLocalVariables(c: Obj, path: string): LocalVariable[] {
  return asArray(c.localVariables, `${path}.localVariables`).map((v, i) => parseType(v, `${path}.localVariables[${i}]`))
}
// Absent in saves from before components referenced configurations, which loads as none.
function parseConfigurationIds(c: Obj, path: string): string[] {
  if (c.configurationIds === undefined) return []
  return asArray(c.configurationIds, `${path}.configurationIds`).map((e, i) => asString(e, `${path}.configurationIds[${i}]`))
}
function parseEnvironmentVariableIds(c: Obj, path: string): string[] {
  return asArray(c.environmentVariableIds, `${path}.environmentVariableIds`).map((e, i) => asString(e, `${path}.environmentVariableIds[${i}]`))
}
// Version 16 showed every port. From 17 on ports start hidden, so an old save loses the nodes nobody linked, which is
// all that hiding costs. Linked nodes stay, because dropping them would delete the user's links.
// Mutates `obj`, which is a throwaway parse of the stored text. Malformed shapes are left for the parsers to reject.
function hideUnlinkedPortNodes(obj: Obj): void {
  if (!Array.isArray(obj.resources)) return
  for (const r of obj.resources as unknown[]) {
    const component = (r as Obj | null)?.component as Obj | null | undefined
    const links = (component?.diagram as Obj | undefined)?.links
    if (!component || !Array.isArray(component.portNodes) || !Array.isArray(links)) continue
    const ends = new Set(links.flatMap((l: Obj) => [l?.sourceId, l?.targetId]))
    component.portNodes = component.portNodes.filter((n: Obj) => ends.has(n?.id))
  }
}
// A node for a port the component lacks could never be shown or removed, so it is rejected at load. A port with no
// node is valid: it is hidden until the user adds one.
function parsePortNodes(c: Obj, path: string, entryIds: ReadonlyMap<string, string[]>): PortPlacementDto[] {
  // Environment variables, local variables and configuration entries are ports too.
  const entries = listedEntryIds(parseConfigurationIds(c, path), entryIds)
  const ports = new Set(
    [...parsePorts(c, 'inputs', path), ...parsePorts(c, 'outputs', path)]
      .map((p) => p.id)
      .concat(parseEnvironmentVariableIds(c, path), parseLocalVariables(c, path).map((v) => v.id), entries),
  )
  const seen = new Set<string>()
  const nodes = asArray(c.portNodes, `${path}.portNodes`).map((v, i): PortPlacementDto => {
    const at = `${path}.portNodes[${i}]`
    const o = asObject(v, at)
    const id = asString(o.id, `${at}.id`)
    const portId = asString(o.portId, `${at}.portId`)
    if (seen.has(id)) throw new PersistenceError(`Duplicate node id ${id}`)
    seen.add(id)
    if (!ports.has(portId)) throw new PersistenceError(`Port node ${id} shows unknown port ${portId}`)
    if (o.position === null) return { id, portId, position: null }
    const p = asObject(o.position, `${at}.position`)
    return { id, portId, position: { x: asNumber(p.x, `${at}.position.x`), y: asNumber(p.y, `${at}.position.y`) } }
  })
  return nodes
}
// Each Port_Node of a component is a node on its child Diagram, with the handles of its port's role.
function portEnds(c: Pick<ComponentDto, 'inputs' | 'outputs' | 'portNodes' | 'environmentVariableIds' | 'configurationIds' | 'localVariables'>, entryIds: ReadonlyMap<string, string[]>): Map<string, End> {
  const inputs = new Set(c.inputs.map((p) => p.id))
  const variables = new Set(c.environmentVariableIds)
  const locals = new Set(c.localVariables.map((v) => v.id))
  const entries = new Set(listedEntryIds(c.configurationIds ?? [], entryIds))
  const end = (role: PortRole): End => ({ source: portNodeHandleIds(role, 'source'), target: portNodeHandleIds(role, 'target') })
  const roleOf = (portId: string): PortRole =>
    inputs.has(portId) ? 'input' : variables.has(portId) ? 'environment' : locals.has(portId) ? 'local' : entries.has(portId) ? 'configuration' : 'output'
  return new Map(c.portNodes.map((n) => [n.id, end(roleOf(n.portId))] as const))
}
function parseShape(v: unknown, path: string): ShapeDto {
  const o = asObject(v, path)
  const pos = asObject(o.position, `${path}.position`)
  const size = o.size === undefined ? undefined : asObject(o.size, `${path}.size`)
  if (!isShapeKind(o.kind)) throw malformed(`${path}.kind`)
  return {
    id: asString(o.id, `${path}.id`),
    kind: o.kind,
    name: asString(o.name, `${path}.name`),
    position: { x: asNumber(pos.x, `${path}.position.x`), y: asNumber(pos.y, `${path}.position.y`) },
    ...(size && { size: { width: asNumber(size.width, `${path}.size.width`), height: asNumber(size.height, `${path}.size.height`) } }),
  }
}
function parseDiagram(v: unknown, path: string, resourceEnds: ReadonlyMap<string, End>, ports: ReadonlyMap<string, End>): DiagramDto {
  const o = asObject(v, path)
  const vp = asObject(o.viewport, `${path}.viewport`)
  const placements = asArray(o.placements, `${path}.placements`).map((p, i) =>
    parsePlacement(p, `${path}.placements[${i}]`, resourceEnds),
  )
  // Absent in data saved before shapes existed.
  const shapes = asArray(o.shapes ?? [], `${path}.shapes`).map((s, i) => parseShape(s, `${path}.shapes[${i}]`))
  const links = asArray(o.links, `${path}.links`).map((l, i) => parseLink(l, `${path}.links[${i}]`))
  // Link ends are Placement ids, resolved to the handles of the Resource each Placement references, Shape ids, or port ids of the owning component.
  const ends = new Map<string, End>(ports)
  for (const p of placements) {
    if (ends.has(p.id)) throw new PersistenceError(`Duplicate node id ${p.id}`)
    ends.set(p.id, resourceEnds.get(p.resourceId)!)
  }
  for (const s of shapes) {
    if (ends.has(s.id)) throw new PersistenceError(`Duplicate node id ${s.id}`)
    ends.set(s.id, { source: SIDE_PORTS, target: SIDE_PORTS })
  }
  for (const link of links) {
    // Both endpoints must be in this same Diagram, matching the domain's addLink rule.
    const source = ends.get(link.sourceId)
    const target = ends.get(link.targetId)
    if (!source || !target) throw new PersistenceError(`Link ${link.id} has an endpoint outside its diagram`)
    // Same rule as the domain's addLink, so a stored Link can never point at a missing port.
    const failure = checkLink(source.source, link.sourcePortId, target.target, link.targetPortId)
    if (failure) throw new PersistenceError(`Link ${link.id}: ${failure.message}`)
  }
  return {
    id: asString(o.id, `${path}.id`),
    viewport: {
      x: asNumber(vp.x, `${path}.viewport.x`),
      y: asNumber(vp.y, `${path}.viewport.y`),
      zoom: asNumber(vp.zoom, `${path}.viewport.zoom`),
    },
    placements,
    shapes,
    links,
  }
}

function parseLink(v: unknown, path: string): LinkDto {
  const o = asObject(v, path)
  return {
    id: asString(o.id, `${path}.id`),
    name: asString(o.name, `${path}.name`),
    sourceId: asString(o.sourceId, `${path}.sourceId`),
    targetId: asString(o.targetId, `${path}.targetId`),
    sourcePortId: asString(o.sourcePortId, `${path}.sourcePortId`),
    targetPortId: asString(o.targetPortId, `${path}.targetPortId`),
    ...(o.waypoints !== undefined && {
      waypoints: asArray(o.waypoints, `${path}.waypoints`).map((w, i) => {
        const p = asObject(w, `${path}.waypoints[${i}]`)
        return { x: asNumber(p.x, `${path}.waypoints[${i}].x`), y: asNumber(p.y, `${path}.waypoints[${i}].y`) }
      }),
    }),
  }
}
