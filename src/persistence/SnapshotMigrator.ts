import { SCHEMA_VERSION } from '../domain/WorkspaceSnapshot'
import { PersistenceError } from './PersistenceError'

type Obj = Record<string, unknown>

// Brings a raw v16 or v17 snapshot to the v18 shape. Mutates `obj`, which is a throwaway parse of the stored text.
// Malformed shapes are left for the serializer's parsers to reject. Each later schema change adds its step here.
export function migrateSnapshot(obj: Obj): void {
  const version = obj.schemaVersion
  if (version !== SCHEMA_VERSION && version !== 17 && version !== 16) {
    throw new PersistenceError(`Unsupported schemaVersion: ${String(version)}`)
  }
  if (version === 16) hideUnlinkedPortNodes(obj)
  // A v16 or v17 port or entry has one `typeId`; v18 has a list. Local variables had no type, so they need no step.
  migrateTypeIds(obj)
}

// Version 16 showed every port. From 17 on ports start hidden, so an old save loses the nodes nobody linked, which is
// all that hiding costs. Linked nodes stay, because dropping them would delete the user's links.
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
function migrateTypeIds(obj: Obj): void {
  if (!Array.isArray(obj.resources)) return
  for (const r of obj.resources as unknown[]) {
    const resource = r as Obj | null
    const component = resource?.component as Obj | null | undefined
    const ports = component ? [component.inputs, component.outputs] : []
    for (const list of [...ports, resource?.entries]) {
      if (!Array.isArray(list)) continue
      for (const item of list as unknown[]) if (item && typeof item === 'object') toTypeIds(item as Obj)
    }
  }
}
// A malformed typeId (neither a string nor null) is left in place for the parser to reject through the missing typeIds.
function toTypeIds(item: Obj): void {
  if (!('typeId' in item)) return
  if (typeof item.typeId === 'string') item.typeIds = [item.typeId]
  else if (item.typeId === null) item.typeIds = []
  delete item.typeId
}
