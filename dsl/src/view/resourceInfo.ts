import type { ComponentDefinition } from '../domain/ComponentDefinition'
import type { ConfigEntry } from '../domain/ConfigEntry'
import type { Diagram } from '../domain/Diagram'
import type { LocalVariable } from '../domain/LocalVariable'
import type { Port, PortRole } from '../domain/Port'
import type { Resource } from '../domain/Resource'
import type { ResourceKind } from '../domain/ResourceKinds'
import type { Shape, ShapeKind } from '../domain/Shape'
import type { Workspace } from '../domain/Workspace'
import { displayName } from './displayName'
import { portMarks } from './portMarks'
import { testGroups, type TestGroups } from './testsInfo'

// One labelled block of the info panel; each line is one list item, so a long list stays readable.
export type InfoField = { label: string; lines: string[] }
// `tests` is set only for a resource that has some, so the panel shows no Tests section for the rest.
export type ResourceInfo = { title: string; fields: InfoField[]; tests?: TestGroups }

const NONE = 'none'
const yesNo = (v: boolean | undefined): string => (v ? 'yes' : 'no')
const words = (text: string): string => text.replace('-', ' ').replace(/^./, (c) => c.toUpperCase())

// A field a kind can hold is always listed; a value it does not have reads "none", so a gap is visible as a gap.
const field = (label: string, lines: readonly string[]): InfoField => {
  const kept = lines.filter((l) => l !== '')
  return { label, lines: kept.length > 0 ? kept : [NONE] }
}
const one = (label: string, value: string | null | undefined): InfoField => field(label, [value ?? ''])

// Names a builder needs, read once from the workspace.
type Names = {
  workspace: Workspace
  type: (id: string) => string | undefined
  types: (ids: readonly string[] | undefined) => string
  env: (id: string | undefined) => string
}
const namesOf = (workspace: Workspace): Names => {
  const type = (id: string): string | undefined => workspace.types.find((t) => t.id === id)?.name
  return {
    workspace,
    type,
    types: (ids) => (ids ?? []).flatMap((id) => type(id) ?? []).join(' | '),
    env: (id) => (id ? (workspace.environmentVariables.find((v) => v.id === id)?.name ?? '') : ''),
  }
}
const annotationLines = (workspace: Workspace, ...targetIds: (string | undefined)[]): string[] =>
  workspace.annotations.filter((a) => targetIds.includes(a.targetId)).map((a) => `${a.kind} (${a.status}): ${a.text}`)

// A typed value (port, entry, local variable) as one field per attribute, each line "label: value".
const typeLines = (n: Names, typeIds: readonly string[] | undefined, nullable: boolean | undefined): string[] => [
  `Type: ${n.types(typeIds) || NONE}`,
  `Nullable: ${yesNo(nullable)}`,
]
const portLines = (n: Names, p: Port): string[] => [
  ...typeLines(n, p.typeIds, p.nullable),
  `Optional: ${yesNo(p.optional)}`,
  `Multiple: ${yesNo(p.multiple)}`,
  `Validation: ${p.validation || NONE}`,
]
const entryLines = (n: Names, e: ConfigEntry): string[] => [
  `Key: ${e.key}`,
  ...typeLines(n, e.typeIds, e.nullable),
  `Default: ${e.default !== undefined ? `"${e.default}"` : NONE}`,
  `Options: ${e.options?.join(', ') || NONE}`,
  `Section: ${e.section || NONE}`,
  `Note: ${e.note || NONE}`,
  `Defines environment variable: ${n.env(e.definesEnvVariableId) || NONE}`,
]
const variableLines = (n: Names, v: Omit<LocalVariable, 'id' | 'name'>): string[] => [...typeLines(n, v.typeIds, v.nullable), `Format: ${v.format || NONE}`]

// The data type in full: its kind, and the enum values or struct fields it holds.
function dataTypeFields(n: Names, typeId: string | null): InfoField[] {
  const type = typeId ? n.workspace.types.find((t) => t.id === typeId) : undefined
  const kind = type?.kind ?? 'primitive'
  const fields = [one('Data type', type?.name), one('Data type kind', type ? kind : '')]
  if (kind === 'enum') fields.push(field('Enum values', type?.values ?? []))
  if (kind === 'struct') fields.push(field('Struct fields', (type?.fields ?? []).map((f) => `${f.name} : ${n.type(f.typeId) ?? NONE}`)))
  return fields
}
const membersField = (resource: Resource, workspace: Workspace): InfoField =>
  field(
    'Members',
    (resource.members ?? []).flatMap((id) => {
      const member = workspace.resources.get(id)
      return member ? `${member.name} (${member.kind})` : []
    }),
  )
const placementsField = (resource: Resource, workspace: Workspace): InfoField => {
  const count = workspace.placementCount(resource.id)
  return one('Placements', count === 1 ? '1 placement' : `${count} placements`)
}

type ResourceContext = { resource: Resource; names: Names; placementId?: string }
// The fields every kind ends with. A resource's annotations and those on this one placement are listed together.
const head = ({ resource }: ResourceContext): InfoField[] => [one('Kind', words(resource.kind)), one('Name', resource.name)]
const tail = ({ resource, names, placementId }: ResourceContext): InfoField[] => [
  one('Note', resource.note),
  placementsField(resource, names.workspace),
  field('Annotations', annotationLines(names.workspace, resource.id, placementId)),
]

const namesIn = (list: readonly { id: string; name: string }[], ids: readonly string[]): string[] => ids.flatMap((id) => list.find((x) => x.id === id)?.name ?? [])

export function artifactInfo(c: ResourceContext): InfoField[] {
  return [...head(c), ...dataTypeFields(c.names, c.resource.typeId), one('Format', c.resource.format), one('Example', c.resource.example), ...tail(c)]
}
export function inputObjectInfo(c: ResourceContext): InfoField[] {
  return [...head(c), ...dataTypeFields(c.names, c.resource.typeId), one('Example', c.resource.example), ...tail(c)]
}
export function databaseInfo(c: ResourceContext): InfoField[] {
  return [...head(c), ...tail(c)]
}
export function userInfo(c: ResourceContext): InfoField[] {
  return [...head(c), ...tail(c)]
}
export function textInfo(c: ResourceContext): InfoField[] {
  return [...head(c), ...tail(c)]
}
export function repositoryInfo(c: ResourceContext): InfoField[] {
  return [...head(c), one('Remote', c.resource.remote), ...tail(c)]
}
export function directoryInfo(c: ResourceContext): InfoField[] {
  return [...head(c), one('Path', c.resource.path), membersField(c.resource, c.names.workspace), ...tail(c)]
}
export function libraryInfo(c: ResourceContext): InfoField[] {
  return [...head(c), membersField(c.resource, c.names.workspace), ...tail(c)]
}
export function configurationInfo(c: ResourceContext): InfoField[] {
  const entries = c.resource.entries ?? []
  return [
    ...head(c),
    one('Format', c.resource.format),
    one('Preview', c.resource.showPreview ? 'Shown on the node' : 'Hidden'),
    ...(entries.length === 0 ? [field('Entries', [])] : entries.map((e) => field(`Entry ${e.key}`, entryLines(c.names, e)))),
    ...tail(c),
  ]
}
export function componentInfo(c: ResourceContext): InfoField[] {
  const { resource, names } = c
  const { workspace } = names
  const definition = resource.definition
  if (!definition) return [...head(c), ...tail(c)]
  const ports = (label: string, list: readonly Port[]): InfoField[] =>
    list.length === 0 ? [field(`${label}s`, [])] : list.map((p) => {
        const type = names.types(p.typeIds)
        return field(`${label} ${p.name}${portMarks(p)}${type ? ` : ${type}${p.nullable ? '?' : ''}` : ''}`, portLines(names, p))
      })
  return [
    ...head(c),
    one('Imported from', resource.importedFrom),
    ...ports('Input', definition.inputs),
    ...ports('Output', definition.outputs),
    field('Exceptions', namesIn(workspace.exceptions, definition.exceptionIds)),
    field('Log channels', namesIn(workspace.logChannels, definition.logIds)),
    field('Environment variables', namesIn(workspace.environmentVariables, definition.environmentVariableIds)),
    field(
      'Configurations',
      definition.configurationIds.flatMap((id) => workspace.resources.get(id)?.name ?? []),
    ),
    ...(definition.localVariables.length === 0 ? [field('Local variables', [])] : definition.localVariables.map((v) => field(`Local variable ${v.name}`, variableLines(names, v)))),
    one('Definition notes', definition.notes),
    ...tail(c),
  ]
}

// One builder per resource kind, so each kind lists exactly what it can hold.
const RESOURCE_BUILDERS: Record<ResourceKind, (c: ResourceContext) => InfoField[]> = {
  artifact: artifactInfo,
  'input-object': inputObjectInfo,
  database: databaseInfo,
  user: userInfo,
  text: textInfo,
  repository: repositoryInfo,
  directory: directoryInfo,
  library: libraryInfo,
  configuration: configurationInfo,
  component: componentInfo,
}

// Everything the model holds about one Resource, as plain text for a read-only panel. `placementId` adds the
// annotations written on that one placement.
export function resourceInfo(resource: Resource, workspace: Workspace, placementId?: string): ResourceInfo {
  const fields = RESOURCE_BUILDERS[resource.kind]({ resource, names: namesOf(workspace), placementId })
  const tests = testGroups(resource)
  return { title: displayName(resource, workspace.types, 'Unnamed'), fields, ...(tests && { tests }) }
}

type ShapeContext = { shape: Shape; diagram: Diagram; workspace: Workspace }
const shapeHead = ({ shape }: ShapeContext): InfoField[] => [one('Kind', words(shape.kind)), one('Name', shape.name)]
const shapeTail = ({ shape, workspace }: ShapeContext): InfoField[] => [field('Annotations', annotationLines(workspace, shape.id))]
export const boxInfo = (c: ShapeContext): InfoField[] => [...shapeHead(c), ...shapeTail(c)]
export const diamondInfo = (c: ShapeContext): InfoField[] => [...shapeHead(c), ...shapeTail(c)]
export function frameInfo(c: ShapeContext): InfoField[] {
  const name = (id: string): string[] => {
    const inside = c.diagram.resourceOf(id)?.name ?? c.diagram.shapes.find((s) => s.id === id)?.name
    return inside ? [inside] : []
  }
  return [...shapeHead(c), field('Contains', c.shape.members.flatMap(name)), ...shapeTail(c)]
}
const SHAPE_BUILDERS: Record<ShapeKind, (c: ShapeContext) => InfoField[]> = { box: boxInfo, diamond: diamondInfo, frame: frameInfo }

export function shapeInfo(shape: Shape, diagram: Diagram, workspace: Workspace): ResourceInfo {
  return { title: shape.name || 'Unnamed', fields: SHAPE_BUILDERS[shape.kind]({ shape, diagram, workspace }) }
}

// What a port node can show depends on its role: a port has a type and flags, a variable only a name, a local variable a
// type and format, and a configuration entry the entry's own attributes.
type PortContext = { role: PortRole; port?: Port; entry?: ConfigEntry; variable?: { name: string; typeIds?: string[]; nullable?: boolean; format?: string }; names: Names }
const portHead = (role: PortRole, name: string): InfoField[] => [one('Role', `${words(role)}${role === 'environment' || role === 'local' || role === 'configuration' ? '' : ' port'}`), one('Name', name)]
export const inputPortInfo = (c: PortContext): InfoField[] => [...portHead('input', c.port?.name ?? ''), field('Attributes', c.port ? portLines(c.names, c.port) : [])]
export const outputPortInfo = (c: PortContext): InfoField[] => [...portHead('output', c.port?.name ?? ''), field('Attributes', c.port ? portLines(c.names, c.port) : [])]
export const environmentPortInfo = (c: PortContext): InfoField[] => portHead('environment', c.variable?.name ?? '')
export const exceptionPortInfo = (c: PortContext): InfoField[] => portHead('exception', c.variable?.name ?? '')
export const logPortInfo = (c: PortContext): InfoField[] => portHead('log', c.variable?.name ?? '')
export const localPortInfo = (c: PortContext): InfoField[] => [
  ...portHead('local', c.variable?.name ?? ''),
  field('Attributes', variableLines(c.names, c.variable ?? {})),
]
export const configurationPortInfo = (c: PortContext): InfoField[] => [...portHead('configuration', c.entry?.key ?? ''), field('Attributes', c.entry ? entryLines(c.names, c.entry) : [])]
const PORT_BUILDERS: Record<PortRole, (c: PortContext) => InfoField[]> = {
  input: inputPortInfo,
  output: outputPortInfo,
  environment: environmentPortInfo,
  local: localPortInfo,
  configuration: configurationPortInfo,
  exception: exceptionPortInfo,
  log: logPortInfo,
}

// A port node of the open component. Null when the node is no port of it.
export function portInfo(owner: ComponentDefinition, nodeId: string, workspace: Workspace): ResourceInfo | null {
  const role = owner.portRole(nodeId)
  if (!role) return null
  const portId = owner.portPlacement(nodeId)?.portId
  const port = owner.portOf(nodeId)
  const entry = role === 'configuration' ? owner.configurationEntries().find((e) => e.id === portId) : undefined
  const catalog = role === 'environment' ? workspace.environmentVariables : role === 'exception' ? workspace.exceptions : role === 'log' ? workspace.logChannels : owner.localVariables
  const variable = role === 'local' || role === 'environment' || role === 'exception' || role === 'log' ? catalog.find((v) => v.id === portId) : undefined
  if (!port && !entry && !variable) return null
  const fields = PORT_BUILDERS[role]({ role, port, entry, variable, names: namesOf(workspace) })
  return { title: port?.name ?? entry?.key ?? variable?.name ?? 'Unnamed', fields }
}

// The info for whatever node was clicked: a placement, a shape, or a port node of the open component. `portNodeId` is the
// node a port copy shows. Null for an id that is none of these.
export function nodeInfo(diagram: Diagram, owner: ComponentDefinition | null, workspace: Workspace, nodeId: string, portNodeId?: string): ResourceInfo | null {
  const resource = diagram.resourceOf(nodeId)
  if (resource) return resourceInfo(resource, workspace, nodeId)
  const shape = diagram.shapes.find((s) => s.id === nodeId)
  if (shape) return shapeInfo(shape, diagram, workspace)
  return owner ? portInfo(owner, portNodeId ?? nodeId, workspace) : null
}
