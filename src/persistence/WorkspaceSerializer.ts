import { ANNOTATION_KINDS, ANNOTATION_STATUSES, type AnnotationKind, type AnnotationStatus } from '../domain/Annotation'
import type { ConfigEntry } from '../domain/ConfigEntry'
import type { DataType } from '../domain/DataType'
import type { EnvironmentVariable } from '../domain/EnvironmentVariable'
import type { ExceptionType } from '../domain/ExceptionType'
import type { LocalVariable } from '../domain/LocalVariable'
import { checkStructs } from '../domain/TypeShapeRules'
import { findCycle } from '../domain/DiagramGraph'
import { checkLink } from '../domain/LinkRules'
import { portNodeHandleIds, type Port, type PortRole } from '../domain/Port'
import { DomainError } from '../domain/DomainError'
import { ResourceMembers } from '../domain/ResourceMembers'
import { handleIds, hasExample, hasFormat, hasMembers, isResourceKind, kindInvariantError, SIDE_PORTS } from '../domain/ResourceKinds'
import { isShapeKind } from '../domain/Shape'
import type { Workspace } from '../domain/Workspace'
import { SCHEMA_VERSION, type AnnotationDto, type ComponentDto, type DiagramDto, type LinkDto, type PlacementDto, type PortPlacementDto, type ProjectDto, type ResourceDto, type ShapeDto, type WorkspaceSnapshot } from '../domain/WorkspaceSnapshot'
import { PersistenceError } from './PersistenceError'
import { migrateSnapshot } from './SnapshotMigrator'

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
    migrateSnapshot(obj)
    const types = asArray(obj.types, 'types').map((t, i) => parseDataType(t, `types[${i}]`))
    const knownTypeIds = new Set(types.map((t) => t.id))
    for (const f of types.flatMap((t) => t.fields ?? [])) {
      if (!knownTypeIds.has(f.typeId)) throw new PersistenceError(`Struct field uses unknown type ${f.typeId}`)
    }
    if (checkStructs(types)) throw new PersistenceError('Struct types contain themselves')
    const exceptions = asArray(obj.exceptions, 'exceptions').map((e, i) => parseType(e, `exceptions[${i}]`))
    // Saves from before Log Channels have no `logs`.
    const logs = obj.logs === undefined ? [] : asArray(obj.logs, 'logs').map((e, i) => parseType(e, `logs[${i}]`))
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
      ...(h.note !== undefined && { note: h.note }),
      ...(h.example !== undefined && { example: h.example }),
      ...(h.showPreview !== undefined && { showPreview: h.showPreview }),
      ...(h.importedFrom !== undefined && { importedFrom: h.importedFrom }),
      ...(h.path !== undefined && { path: h.path }),
      ...(h.members !== undefined && { members: h.members }),
      component: h.component && {
        inputs: h.component.inputs,
        outputs: h.component.outputs,
        portNodes: h.component.portNodes,
        notes: h.component.notes,
        exceptionIds: h.component.exceptionIds,
        logIds: h.component.logIds,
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
    assertLogsExist(resources, new Set(logs.map((l) => l.id)))
    assertEnvironmentVariablesExist(resources, new Set(environmentVariables.map((v) => v.id)))
    assertEntryVariablesExist(resources, new Set(environmentVariables.map((v) => v.id)))
    assertConfigurationsExist(resources)
    assertMembersValid(resources)
    const annotations = parseAnnotations(obj.annotations, resources, diagrams.map((d) => d.diagram))
    return { schemaVersion: SCHEMA_VERSION, project: parseProject(obj.project), types, exceptions, logs, environmentVariables, resources, diagrams, ...(annotations.length > 0 && { annotations }) }
  }
}

// Absent loads as empty. A dangling target is corrupt: the Annotation could never be shown or removed.
function parseAnnotations(v: unknown, resources: readonly ResourceDto[], topDiagrams: readonly DiagramDto[]): AnnotationDto[] {
  if (v === undefined) return []
  const resourceIds = new Set(resources.map((r) => r.id))
  const placementIds = new Set([...topDiagrams, ...resources.flatMap((r) => (r.component ? [r.component.diagram] : []))].flatMap((d) => d.placements.map((p) => p.id)))
  const seen = new Set<string>()
  return asArray(v, 'annotations').map((a, i) => {
    const path = `annotations[${i}]`
    const o = asObject(a, path)
    const id = asString(o.id, `${path}.id`)
    if (seen.has(id)) throw new PersistenceError(`Duplicate annotation id ${id}`)
    seen.add(id)
    if (!(ANNOTATION_KINDS as readonly unknown[]).includes(o.kind)) throw malformed(`${path}.kind`)
    if (!(ANNOTATION_STATUSES as readonly unknown[]).includes(o.status)) throw malformed(`${path}.status`)
    if (o.targetKind !== 'resource' && o.targetKind !== 'placement') throw malformed(`${path}.targetKind`)
    const targetId = asString(o.targetId, `${path}.targetId`)
    if (!(o.targetKind === 'resource' ? resourceIds : placementIds).has(targetId)) throw new PersistenceError(`Annotation targets unknown ${o.targetKind} ${targetId}`)
    return { id, kind: o.kind as AnnotationKind, text: asString(o.text, `${path}.text`), status: o.status as AnnotationStatus, targetId, targetKind: o.targetKind }
  })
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
// Absent kind, values and fields load as a primitive, so older saves load.
function parseDataType(v: unknown, path: string): DataType {
  const o = asObject(v, path)
  const kind = o.kind ?? 'primitive'
  if (kind !== 'primitive' && kind !== 'enum' && kind !== 'struct') throw malformed(`${path}.kind`)
  const values = o.values === undefined ? [] : asArray(o.values, `${path}.values`).map((x, i) => asString(x, `${path}.values[${i}]`))
  const fields =
    o.fields === undefined
      ? []
      : asArray(o.fields, `${path}.fields`).map((f, i) => {
          const fo = asObject(f, `${path}.fields[${i}]`)
          return { name: asString(fo.name, `${path}.fields[${i}].name`), typeId: asString(fo.typeId, `${path}.fields[${i}].typeId`) }
        })
  return {
    id: asString(o.id, `${path}.id`),
    name: asString(o.name, `${path}.name`),
    ...(kind !== 'primitive' && { kind }),
    ...(kind === 'enum' && values.length > 0 && { values }),
    ...(kind === 'struct' && fields.length > 0 && { fields }),
  }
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
    typeIds: parseTypeIds(o.typeIds, `${path}.typeIds`),
    ...(asFlag(o.nullable, `${path}.nullable`) && { nullable: true }),
    ...(asFlag(o.multiple, `${path}.multiple`) && { multiple: true }),
    ...(asFlag(o.optional, `${path}.optional`) && { optional: true }),
    ...(optionalText(o.validation, `${path}.validation`) && { validation: o.validation as string }),
  }
}
function parseTypeIds(v: unknown, path: string): string[] {
  return asArray(v, path).map((id, i) => asString(id, `${path}[${i}]`))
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
      const missing = p.typeIds.find((id) => !typeIds.has(id))
      if (missing !== undefined) throw new PersistenceError(`Port uses unknown type ${missing}`)
    }
    for (const v of component?.localVariables ?? []) {
      const missing = v.typeIds?.find((id) => !typeIds.has(id))
      if (missing !== undefined) throw new PersistenceError(`Local variable uses unknown type ${missing}`)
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
// Same reasoning: a dangling log channel id could never be shown or fixed.
function assertLogsExist(resources: readonly ResourceDto[], logIds: ReadonlySet<string>): void {
  for (const r of resources) {
    const missing = r.component?.logIds?.find((id) => !logIds.has(id))
    if (missing !== undefined) throw new PersistenceError(`Component uses unknown log channel ${missing}`)
  }
}
// Same reasoning again: a dangling environment variable id could never be shown or fixed.
function assertEnvironmentVariablesExist(resources: readonly ResourceDto[], variableIds: ReadonlySet<string>): void {
  for (const r of resources) {
    const missing = r.component?.environmentVariableIds.find((id) => !variableIds.has(id))
    if (missing !== undefined) throw new PersistenceError(`Component uses unknown environment variable ${missing}`)
  }
}
function assertEntryVariablesExist(resources: readonly ResourceDto[], variableIds: ReadonlySet<string>): void {
  for (const e of resources.flatMap((r) => r.entries ?? [])) {
    if (e.definesEnvVariableId !== undefined && !variableIds.has(e.definesEnvVariableId)) {
      throw new PersistenceError(`Entry defines unknown environment variable ${e.definesEnvVariableId}`)
    }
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
// A member that is missing, of a disallowed kind, or part of a directory cycle could never be shown or fixed, so it is corrupt.
function assertMembersValid(resources: readonly ResourceDto[]): void {
  const byId = new Map(resources.map((r) => [r.id, { kind: r.kind, members: r.members ?? null }]))
  for (const r of resources) {
    if (!r.members) continue
    try {
      ResourceMembers.check(r.id, r.kind, r.members, (id) => byId.get(id))
    } catch (e) {
      if (e instanceof DomainError) throw new PersistenceError(`Resource ${r.id}: ${e.message}`)
      throw e
    }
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
  const note = o.note === undefined ? undefined : asString(o.note, `${path}.note`)
  if (o.example !== undefined && !hasExample(kind)) throw new PersistenceError(`Resource ${id}: A ${kind} resource cannot have an example.`)
  const example = o.example === undefined ? undefined : asString(o.example, `${path}.example`)
  if (o.showPreview !== undefined && kind !== 'configuration') throw new PersistenceError(`Resource ${id}: A ${kind} resource cannot show a preview.`)
  if (o.showPreview !== undefined && typeof o.showPreview !== 'boolean') throw malformed(`${path}.showPreview`)
  const showPreview = o.showPreview as boolean | undefined
  if (o.importedFrom !== undefined && kind !== 'component') throw new PersistenceError(`Resource ${id}: A ${kind} resource cannot have an import source.`)
  const importedFrom = o.importedFrom === undefined ? undefined : asString(o.importedFrom, `${path}.importedFrom`)
  if (o.path !== undefined && kind !== 'directory') throw new PersistenceError(`Resource ${id}: A ${kind} resource cannot have a path.`)
  const dirPath = o.path === undefined ? undefined : asString(o.path, `${path}.path`)
  if (o.members !== undefined && !hasMembers(kind)) throw new PersistenceError(`Resource ${id}: A ${kind} resource cannot have members.`)
  const members = o.members === undefined ? undefined : asArray(o.members, `${path}.members`).map((m, i) => asString(m, `${path}.members[${i}]`))
  let component: ResourceHeader['component'] = null
  if (o.component !== null) {
    const c = asObject(o.component, `${path}.component`)
    component = {
      inputs: parsePorts(c, 'inputs', `${path}.component`),
      outputs: parsePorts(c, 'outputs', `${path}.component`),
      portNodes: parsePortNodes(c, `${path}.component`, entryIds),
      notes: asString(c.notes, `${path}.component.notes`),
      exceptionIds: asArray(c.exceptionIds, `${path}.component.exceptionIds`).map((e, i) => asString(e, `${path}.component.exceptionIds[${i}]`)),
      logIds: parseLogIds(c, `${path}.component`),
      environmentVariableIds: parseEnvironmentVariableIds(c, `${path}.component`),
      configurationIds: parseConfigurationIds(c, `${path}.component`),
      localVariables: parseLocalVariables(c, `${path}.component`),
      rawDiagram: c.diagram,
    }
  }
  return { id, kind, name: asString(o.name, `${path}.name`), typeId, ...(remote !== undefined && { remote }), ...(format !== undefined && { format }), ...(entries !== undefined && { entries }), ...(note !== undefined && { note }), ...(example !== undefined && { example }), ...(showPreview !== undefined && { showPreview }), ...(importedFrom !== undefined && { importedFrom }), ...(dirPath !== undefined && { path: dirPath }), ...(members !== undefined && { members }), component }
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
  const entryTypeIds = parseTypeIds(o.typeIds, `${path}.typeIds`)
  const options = o.options === undefined ? [] : asArray(o.options, `${path}.options`).map((x, i) => asString(x, `${path}.options[${i}]`))
  const missing = entryTypeIds.find((id) => !typeIds.has(id))
  if (missing !== undefined) throw new PersistenceError(`Entry uses unknown type ${missing}`)
  return {
    id: asString(o.id, `${path}.id`),
    key: asString(o.key, `${path}.key`),
    typeIds: entryTypeIds,
    ...(asFlag(o.nullable, `${path}.nullable`) && { nullable: true }),
    note: asString(o.note, `${path}.note`),
    // Absent or empty values are dropped so older saves load. Sections are not checked against the format, which may be edited later.
    ...(options.length > 0 && { options }),
    ...(optionalText(o.default, `${path}.default`) && { default: o.default as string }),
    ...(optionalText(o.section, `${path}.section`) && { section: o.section as string }),
    ...(optionalText(o.definesEnvVariableId, `${path}.definesEnvVariableId`) && { definesEnvVariableId: o.definesEnvVariableId as string }),
  }
}
// True when the field holds a non-empty string; absent is empty, any other type is corrupt.
function optionalText(v: unknown, path: string): boolean {
  return v !== undefined && asString(v, path) !== ''
}
function parseLocalVariables(c: Obj, path: string): LocalVariable[] {
  return asArray(c.localVariables, `${path}.localVariables`).map((v, i) => {
    const at = `${path}.localVariables[${i}]`
    const o = asObject(v, at)
    const { id, name } = parseType(o, at)
    // Empty values are dropped so older data round-trips unchanged.
    const typeIds = o.typeIds === undefined ? [] : parseTypeIds(o.typeIds, `${at}.typeIds`)
    const format = o.format === undefined ? '' : asString(o.format, `${at}.format`)
    return {
      id,
      name,
      ...(typeIds.length > 0 && { typeIds }),
      ...(asFlag(o.nullable, `${at}.nullable`) && { nullable: true }),
      ...(format !== '' && { format }),
    }
  })
}
// Absent in saves from before components referenced configurations, which loads as none.
function parseLogIds(c: Obj, path: string): string[] {
  if (c.logIds === undefined) return []
  return asArray(c.logIds, `${path}.logIds`).map((e, i) => asString(e, `${path}.logIds[${i}]`))
}
function parseConfigurationIds(c: Obj, path: string): string[] {
  if (c.configurationIds === undefined) return []
  return asArray(c.configurationIds, `${path}.configurationIds`).map((e, i) => asString(e, `${path}.configurationIds[${i}]`))
}
function parseEnvironmentVariableIds(c: Obj, path: string): string[] {
  return asArray(c.environmentVariableIds, `${path}.environmentVariableIds`).map((e, i) => asString(e, `${path}.environmentVariableIds[${i}]`))
}
// A node for a port the component lacks could never be shown or removed, so it is rejected at load. A port with no
// node is valid: it is hidden until the user adds one.
function parsePortNodes(c: Obj, path: string, entryIds: ReadonlyMap<string, string[]>): PortPlacementDto[] {
  // Environment variables, local variables and configuration entries are ports too.
  const entries = listedEntryIds(parseConfigurationIds(c, path), entryIds)
  const ports = new Set(
    [...parsePorts(c, 'inputs', path), ...parsePorts(c, 'outputs', path)]
      .map((p) => p.id)
      .concat(asArray(c.exceptionIds, `${path}.exceptionIds`).map((e, i) => asString(e, `${path}.exceptionIds[${i}]`)), parseLogIds(c, path), parseEnvironmentVariableIds(c, path), parseLocalVariables(c, path).map((v) => v.id), entries),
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
function portEnds(c: Pick<ComponentDto, 'inputs' | 'outputs' | 'portNodes' | 'exceptionIds' | 'logIds' | 'environmentVariableIds' | 'configurationIds' | 'localVariables'>, entryIds: ReadonlyMap<string, string[]>): Map<string, End> {
  const inputs = new Set(c.inputs.map((p) => p.id))
  const exceptions = new Set(c.exceptionIds)
  const logs = new Set(c.logIds ?? [])
  const variables = new Set(c.environmentVariableIds)
  const locals = new Set(c.localVariables.map((v) => v.id))
  const entries = new Set(listedEntryIds(c.configurationIds ?? [], entryIds))
  const end = (role: PortRole): End => ({ source: portNodeHandleIds(role, 'source'), target: portNodeHandleIds(role, 'target') })
  const roleOf = (portId: string): PortRole =>
    inputs.has(portId) ? 'input' : exceptions.has(portId) ? 'exception' : logs.has(portId) ? 'log' : variables.has(portId) ? 'environment' : locals.has(portId) ? 'local' : entries.has(portId) ? 'configuration' : 'output'
  return new Map(c.portNodes.map((n) => [n.id, end(roleOf(n.portId))] as const))
}
function parseShape(v: unknown, path: string): ShapeDto {
  const o = asObject(v, path)
  const pos = asObject(o.position, `${path}.position`)
  const size = o.size === undefined ? undefined : asObject(o.size, `${path}.size`)
  if (!isShapeKind(o.kind)) throw malformed(`${path}.kind`)
  // Absent in data saved before frames existed.
  const members = asArray(o.members ?? [], `${path}.members`).map((m, i) => asString(m, `${path}.members[${i}]`))
  if (members.length > 0 && o.kind !== 'frame') throw malformed(`${path}.members`)
  return {
    id: asString(o.id, `${path}.id`),
    kind: o.kind,
    name: asString(o.name, `${path}.name`),
    position: { x: asNumber(pos.x, `${path}.position.x`), y: asNumber(pos.y, `${path}.position.y`) },
    ...(size && { size: { width: asNumber(size.width, `${path}.size.width`), height: asNumber(size.height, `${path}.size.height`) } }),
    ...(members.length > 0 && { members }),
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
    // A frame has no handles, so any Link to it fails the port check below.
    ends.set(s.id, s.kind === 'frame' ? { source: [], target: [] } : { source: SIDE_PORTS, target: SIDE_PORTS })
  }
  const nodeIds = new Set([...placements, ...shapes].map((n) => n.id))
  for (const s of shapes) {
    for (const m of s.members ?? []) {
      if (m === s.id || !nodeIds.has(m)) throw new PersistenceError(`Frame ${s.id} has an invalid member ${m}`)
    }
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
