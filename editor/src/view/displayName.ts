import type { DataType } from '../domain/DataType'
import type { Resource } from '../domain/Resource'

/**
 * The label shown for a Resource. An unnamed typed Resource shows its Data Type's name; the stored name
 * stays empty so the type name never becomes the Resource's own name.
 */
export function displayName(resource: Pick<Resource, 'name' | 'typeId'>, types: readonly DataType[], fallback = ''): string {
  if (resource.name) return resource.name
  const typeName = resource.typeId ? types.find((t) => t.id === resource.typeId)?.name : undefined
  return typeName || fallback
}
