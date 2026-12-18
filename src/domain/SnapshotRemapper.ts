import type { CatalogEntry } from './Catalog'
import type { ConfigEntry } from './ConfigEntry'
import type { DataType } from './DataType'
import type { IdGenerator } from './IdGenerator'
import type { ComponentDto, DiagramDto, ResourceDto, WorkspaceSnapshot } from './WorkspaceSnapshot'

export type RemapTarget = {
  types: readonly DataType[]
  exceptions: readonly CatalogEntry[]
  logs: readonly CatalogEntry[]
  environmentVariables: readonly CatalogEntry[]
}
export type Remapped = {
  // Every copied Resource, with new ids throughout. The chosen ones are named in `topIds`.
  resources: ResourceDto[]
  topIds: string[]
  // Catalog entries the target lacks; entries matched by name are not repeated here.
  types: DataType[]
  exceptions: CatalogEntry[]
  logs: CatalogEntry[]
  environmentVariables: CatalogEntry[]
}

// Pure: reads a validated snapshot and returns copies that share no id with it. Annotations are not copied.
// Catalog entries match the target by case-insensitive name, so an import never duplicates "string".
export function remapComponents(snapshot: WorkspaceSnapshot, componentIds: readonly string[], ids: IdGenerator, target: RemapTarget): Remapped {
  const source = new Map(snapshot.resources.map((r) => [r.id, r]))
  const needed = closure(componentIds, source)
  const included = snapshot.resources.filter((r) => needed.has(r.id))

  const map = new Map<string, string>()
  const fresh = (id: string) => map.set(id, ids.next())
  // Ids that are not registered (the side handles 'top', 'left', ...) are kept.
  const m = (id: string) => map.get(id) ?? id
  for (const r of included) {
    fresh(r.id)
    r.entries?.forEach((e) => fresh(e.id))
    if (r.component) {
      const c = r.component
      ;[...c.inputs, ...c.outputs, ...c.portNodes, ...c.localVariables].forEach((x) => fresh(x.id))
      freshDiagram(c.diagram, fresh)
    }
  }

  const additions = remapCatalogs(snapshot, included, ids, target, map)
  const topIds = componentIds.filter((id, i) => componentIds.indexOf(id) === i).map(m)
  const top = new Set(topIds)
  const resources = included.map((r): ResourceDto => {
    const { importedFrom: _dropped, ...rest } = r
    void _dropped
    return {
      ...rest,
      id: m(r.id),
      typeId: r.typeId === null ? null : m(r.typeId),
      ...(r.entries && { entries: r.entries.map((e) => remapEntry(e, m)) }),
      ...(r.members && { members: r.members.map(m) }),
      ...(top.has(m(r.id)) && { importedFrom: snapshot.project.name }),
      component: r.component && remapComponent(r.component, m),
    }
  })
  return { resources, topIds, ...additions }
}

// Chosen components plus everything they need: placed Resources (nested components recursively),
// configurations they list and members of directories and libraries.
function closure(componentIds: readonly string[], source: ReadonlyMap<string, ResourceDto>): Set<string> {
  const seen = new Set<string>()
  const pending = [...componentIds]
  while (pending.length > 0) {
    const r = source.get(pending.pop()!)
    if (!r || seen.has(r.id)) continue
    seen.add(r.id)
    pending.push(...(r.members ?? []), ...(r.component?.configurationIds ?? []), ...(r.component?.diagram.placements.map((p) => p.resourceId) ?? []))
  }
  return seen
}

function freshDiagram(d: DiagramDto, fresh: (id: string) => void): void {
  fresh(d.id)
  ;[...d.placements, ...(d.shapes ?? []), ...d.links].forEach((x) => fresh(x.id))
}

function remapEntry(e: ConfigEntry, m: (id: string) => string): ConfigEntry {
  return {
    ...e,
    id: m(e.id),
    typeIds: e.typeIds.map(m),
    ...(e.options && { options: [...e.options] }),
    ...(e.definesEnvVariableId !== undefined && { definesEnvVariableId: m(e.definesEnvVariableId) }),
  }
}

function remapComponent(c: ComponentDto, m: (id: string) => string): ComponentDto {
  const port = <P extends { id: string; typeIds: string[] }>(p: P): P => ({ ...p, id: m(p.id), typeIds: p.typeIds.map(m) })
  const d = c.diagram
  return {
    ...c,
    inputs: c.inputs.map(port),
    outputs: c.outputs.map(port),
    portNodes: c.portNodes.map((n) => ({ ...n, id: m(n.id), portId: m(n.portId), position: n.position && { ...n.position } })),
    exceptionIds: c.exceptionIds.map(m),
    ...(c.logIds && { logIds: c.logIds.map(m) }),
    environmentVariableIds: c.environmentVariableIds.map(m),
    ...(c.configurationIds && { configurationIds: c.configurationIds.map(m) }),
    localVariables: c.localVariables.map((v) => ({ ...v, id: m(v.id), ...(v.typeIds && { typeIds: v.typeIds.map(m) }) })),
    diagram: {
      ...d,
      id: m(d.id),
      viewport: { ...d.viewport },
      placements: d.placements.map((p) => ({ ...p, id: m(p.id), resourceId: m(p.resourceId) })),
      ...(d.shapes && { shapes: d.shapes.map((s) => ({ ...s, id: m(s.id), ...(s.members && { members: s.members.map(m) }) })) }),
      links: d.links.map((l) => ({
        ...l,
        id: m(l.id),
        sourceId: m(l.sourceId),
        targetId: m(l.targetId),
        sourcePortId: m(l.sourcePortId),
        targetPortId: m(l.targetPortId),
        ...(l.waypoints && { waypoints: l.waypoints.map((w) => ({ ...w })) }),
      })),
    },
  }
}

// Registers every catalog id the copied Resources use in `map`, reusing target ids where the name matches.
function remapCatalogs(
  snapshot: WorkspaceSnapshot,
  included: readonly ResourceDto[],
  ids: IdGenerator,
  target: RemapTarget,
  map: Map<string, string>,
): Pick<Remapped, 'types' | 'exceptions' | 'logs' | 'environmentVariables'> {
  const used = { types: new Set<string>(), exceptions: new Set<string>(), logs: new Set<string>(), environmentVariables: new Set<string>() }
  for (const r of included) {
    if (r.typeId) used.types.add(r.typeId)
    r.entries?.forEach((e) => {
      e.typeIds.forEach((t) => used.types.add(t))
      if (e.definesEnvVariableId) used.environmentVariables.add(e.definesEnvVariableId)
    })
    const c = r.component
    if (!c) continue
    ;[...c.inputs, ...c.outputs].forEach((p) => p.typeIds.forEach((t) => used.types.add(t)))
    c.localVariables.forEach((v) => v.typeIds?.forEach((t) => used.types.add(t)))
    c.exceptionIds.forEach((x) => used.exceptions.add(x))
    c.logIds?.forEach((x) => used.logs.add(x))
    c.environmentVariableIds.forEach((x) => used.environmentVariables.add(x))
  }
  // A struct needs the types of its fields too.
  const typeById = new Map(snapshot.types.map((t) => [t.id, t]))
  const queue = [...used.types]
  while (queue.length > 0) {
    typeById.get(queue.pop()!)?.fields?.forEach((f) => {
      if (!used.types.has(f.typeId)) {
        used.types.add(f.typeId)
        queue.push(f.typeId)
      }
    })
  }

  const match = <T extends CatalogEntry>(usedIds: ReadonlySet<string>, from: readonly T[], existing: readonly CatalogEntry[]): T[] => {
    const byName = new Map(existing.map((e) => [e.name.toLowerCase(), e.id]))
    const added: T[] = []
    for (const entry of from.filter((e) => usedIds.has(e.id))) {
      const key = entry.name.toLowerCase()
      const known = byName.get(key)
      if (known !== undefined) {
        map.set(entry.id, known)
        continue
      }
      const id = ids.next()
      byName.set(key, id)
      map.set(entry.id, id)
      added.push({ ...entry, id })
    }
    return added
  }
  const types = match(used.types, snapshot.types, target.types)
  return {
    // Field types are remapped last: a struct may be listed before the type it refers to.
    types: types.map((t) => ({
      ...t,
      ...(t.values && { values: [...t.values] }),
      ...(t.fields && { fields: t.fields.map((f) => ({ ...f, typeId: map.get(f.typeId) ?? f.typeId })) }),
    })),
    exceptions: match(used.exceptions, snapshot.exceptions, target.exceptions),
    logs: match(used.logs, snapshot.logs ?? [], target.logs),
    environmentVariables: match(used.environmentVariables, snapshot.environmentVariables, target.environmentVariables),
  }
}
