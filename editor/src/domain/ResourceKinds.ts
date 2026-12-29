export type ResourceKind = 'database' | 'repository' | 'artifact' | 'user' | 'input-object' | 'component' | 'text' | 'configuration' | 'directory' | 'library'
export type FixedHandleKind = Exclude<ResourceKind, 'component'>
export type HandleRole = 'source' | 'target'

export const SIDE_PORTS = ['top', 'right', 'bottom', 'left'] as const

// Key order is the display order in the canvas menu and the Resources panel.
export const RESOURCE_KINDS: Record<ResourceKind, { readonly typed: boolean }> = {
  component: { typed: false },
  artifact: { typed: true }, // artifact and input-object carry a Data Type
  database: { typed: false },
  configuration: { typed: false }, // its entries carry the Data Types, not the Resource
  repository: { typed: false },
  directory: { typed: false },
  library: { typed: false },
  user: { typed: false },
  'input-object': { typed: true },
  text: { typed: false },
}
// A component has no entry: its handles are its ports, which the caller supplies, plus the side handles.
export const FIXED_HANDLES: Record<FixedHandleKind, { readonly source: readonly string[]; readonly target: readonly string[] }> = {
  database: { source: SIDE_PORTS, target: SIDE_PORTS },
  configuration: { source: SIDE_PORTS, target: SIDE_PORTS },
  repository: { source: SIDE_PORTS, target: SIDE_PORTS },
  directory: { source: SIDE_PORTS, target: SIDE_PORTS },
  library: { source: SIDE_PORTS, target: SIDE_PORTS },
  artifact: { source: SIDE_PORTS, target: SIDE_PORTS },
  user: { source: SIDE_PORTS, target: SIDE_PORTS },
  'input-object': { source: SIDE_PORTS, target: SIDE_PORTS },
  // A label, not a node in the flow, so no Link can end on it.
  text: { source: [], target: [] },
}

// Exception and log ids are extra source handles; absent in data saved before logs existed.
type PortLists = {
  readonly inputs: readonly { readonly id: string }[]
  readonly outputs: readonly { readonly id: string }[]
  readonly exceptionIds?: readonly string[]
  readonly logIds?: readonly string[]
}

// Handle ids valid on a Link end. Takes plain port lists so the serializer can use it on stored data.
export function handleIds(kind: ResourceKind, ports: PortLists | null, role: HandleRole): readonly string[] {
  if (kind !== 'component') return FIXED_HANDLES[kind][role]
  if (!ports) return []
  // The side ids let a Link skip the ports; port ids are generated UUIDs, so they never collide with them.
  if (role === 'target') return [...ports.inputs.map((p) => p.id), ...SIDE_PORTS]
  return [...ports.outputs.map((p) => p.id), ...(ports.exceptionIds ?? []), ...(ports.logIds ?? []), ...SIDE_PORTS]
}

// The one place the kind invariants live. Returns the failure message, or null when they hold.
export function kindInvariantError(kind: ResourceKind, typeId: string | null, hasDefinition: boolean): string | null {
  if ((kind === 'component') !== hasDefinition) {
    return `A ${kind} resource ${hasDefinition ? 'cannot' : 'must'} have a component definition.`
  }
  const typed = RESOURCE_KINDS[kind].typed
  if (typed && typeId === null) return `A ${kind} resource needs a data type.`
  if (!typed && typeId !== null) return `A ${kind} resource cannot have a data type.`
  return null
}

// Free-text sample value, e.g. a sample file name for an artifact or a sample input.
export const hasExample = (kind: ResourceKind): boolean => kind === 'artifact' || kind === 'input-object'
// Free-text file format, e.g. PDF for an artifact or .env for a configuration.
export const hasFormat = (kind: ResourceKind): boolean => kind === 'artifact' || kind === 'configuration'
// Kinds that list other Resources, and the kinds each may list.
export const MEMBER_KINDS: Partial<Record<ResourceKind, readonly ResourceKind[]>> = {
  directory: ['artifact', 'directory'],
  library: ['component'],
}
export const hasMembers = (kind: ResourceKind): boolean => Object.prototype.hasOwnProperty.call(MEMBER_KINDS, kind)
// Optional fields a kind carries, which a transform keeps when the target carries them too. Name and note are on every kind.
export type TransferableField = 'typeId' | 'remote' | 'format' | 'entries' | 'showPreview' | 'example' | 'path' | 'members'
export const KIND_FIELDS: Record<FixedHandleKind, readonly TransferableField[]> = {
  artifact: ['typeId', 'format', 'example'],
  'input-object': ['typeId', 'example'],
  database: [],
  configuration: ['format', 'entries', 'showPreview'],
  repository: ['remote'],
  user: [],
  text: [],
  directory: ['path', 'members'],
  library: ['members'],
}
// Own-property check so inherited keys such as "toString" are not treated as kinds.
export const isResourceKind = (v: unknown): v is ResourceKind =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(RESOURCE_KINDS, v)
