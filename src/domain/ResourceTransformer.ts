import type { Diagram } from './Diagram'
import { DomainError } from './DomainError'
import type { EditLock } from './EditLock'
import type { Link } from './Link'
import { Resource } from './Resource'
import { handleIds, KIND_FIELDS, MEMBER_KINDS, RESOURCE_KINDS, type FixedHandleKind, type ResourceKind, type TransferableField } from './ResourceKinds'

export type TransformOptions = { typeId?: string }
export type TransformPlan = { droppedFields: string[]; droppedLinks: number }
export type KindLookup = (id: string) => ResourceKind | undefined

const FIELD_ORDER: readonly TransferableField[] = ['typeId', 'remote', 'format', 'entries', 'showPreview', 'example', 'path', 'members']

// Empty values are not reported as dropped: nothing is lost by dropping them.
function hasValue(resource: Resource, field: TransferableField): boolean {
  const value = resource[field]
  return Array.isArray(value) ? value.length > 0 : value !== null && value !== '' && value !== false
}

function assertTransformable(resource: Resource, newKind: ResourceKind, options: TransformOptions): asserts newKind is FixedHandleKind {
  if (resource.kind === 'component' || newKind === 'component') {
    throw new DomainError('NOT_TRANSFORMABLE', 'A component cannot be transformed.')
  }
  if (RESOURCE_KINDS[newKind].typed && resource.typeId === null && options.typeId === undefined) {
    throw new DomainError('TYPE_REQUIRED', 'Choose a Data Type.')
  }
}

// A member the new kind may not list is dropped, e.g. the components of a library turned into a directory.
function keptMembers(resource: Resource, newKind: FixedHandleKind, kindOf: KindLookup): string[] {
  const allowed = MEMBER_KINDS[newKind] ?? []
  return (resource.members ?? []).filter((m) => allowed.includes(kindOf(m) as ResourceKind))
}

export const ResourceTransformer = {
  // Throws before anything is changed, so the caller can plan first and apply only after confirmation.
  plan(resource: Resource, newKind: ResourceKind, diagrams: readonly Diagram[], kindOf: KindLookup, options: TransformOptions = {}): TransformPlan {
    assertTransformable(resource, newKind, options)
    const carried = KIND_FIELDS[newKind]
    const droppedFields: string[] = FIELD_ORDER.filter((f) => hasValue(resource, f) && !carried.includes(f))
    if (carried.includes('members') && keptMembers(resource, newKind, kindOf).length < (resource.members?.length ?? 0)) droppedFields.push('members')
    return { droppedFields, droppedLinks: ResourceTransformer.invalidLinks(resource.id, newKind, diagrams).reduce((n, d) => n + d.links.length, 0) }
  },
  invalidLinks(resourceId: string, newKind: ResourceKind, diagrams: readonly Diagram[]): { diagram: Diagram; links: Link[] }[] {
    const source = handleIds(newKind, null, 'source')
    const target = handleIds(newKind, null, 'target')
    return diagrams.map((diagram) => ({ diagram, links: diagram.linksOutsideHandles(resourceId, source, target) })).filter((d) => d.links.length > 0)
  },
  // Builds the replacement with the same id; the caller swaps it into the registry, cleans links and containers, and
  // notifies once, because that needs the whole Workspace.
  build(resource: Resource, newKind: ResourceKind, options: TransformOptions, kindOf: KindLookup, onChange: () => void, lock: EditLock): Resource {
    assertTransformable(resource, newKind, options)
    const has = (f: TransferableField) => KIND_FIELDS[newKind].includes(f)
    return new Resource(
      resource.id,
      newKind,
      resource.name,
      RESOURCE_KINDS[newKind].typed ? (options.typeId ?? resource.typeId) : null,
      null,
      onChange,
      has('remote') ? resource.remote : null,
      has('format') ? resource.format : null,
      has('entries') ? (resource.entries ?? []) : [],
      lock,
      {
        notes: resource.note,
        example: has('example') ? (resource.example ?? '') : undefined,
        showPreview: has('showPreview') ? (resource.showPreview ?? false) : undefined,
        path: has('path') ? (resource.path ?? '') : undefined,
        members: has('members') ? keptMembers(resource, newKind, kindOf) : undefined,
      },
    )
  },
}
