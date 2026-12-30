import type { Workspace } from '../domain/Workspace'

const NONE = 'none'

// One Data Type as the panel shows it. `shape` holds the enum values or the struct fields; a primitive holds none.
export type TypeEntry = { name: string; kind: 'primitive' | 'enum' | 'struct'; shape: string[]; usedBy: string[] }
// One exception type, with the components that throw it.
export type ExceptionEntry = { name: string; note: string; thrownBy: string[] }
export type Catalog = { types: TypeEntry[]; exceptions: ExceptionEntry[] }

const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name)
const sorted = (lines: string[]): string[] => [...lines].sort((a, b) => a.localeCompare(b))

// Every Data Type and exception type of the workspace, sorted by name, with where each is used.
export function buildCatalog(workspace: Workspace): Catalog {
  const used = new Map<string, string[]>()
  const note = (typeIds: readonly string[] | undefined, where: string): void => {
    for (const id of typeIds ?? []) used.set(id, [...(used.get(id) ?? []), where])
  }
  const typeName = (id: string): string => workspace.types.find((t) => t.id === id)?.name ?? NONE
  for (const t of workspace.types) for (const f of t.fields ?? []) note([f.typeId], `field ${f.name} of ${t.name}`)
  for (const r of workspace.resources.all) {
    if (r.typeId) note([r.typeId], `${r.kind} ${r.name}`)
    for (const e of r.entries ?? []) note(e.typeIds, `entry ${e.key} of ${r.name}`)
    const d = r.definition
    if (!d) continue
    for (const p of d.inputs) note(p.typeIds, `input ${p.name} of ${r.name}`)
    for (const p of d.outputs) note(p.typeIds, `output ${p.name} of ${r.name}`)
    for (const v of d.localVariables) note(v.typeIds, `variable ${v.name} of ${r.name}`)
  }
  const types = workspace.types.map((t): TypeEntry => {
    const kind = t.kind ?? 'primitive'
    const shape = kind === 'enum' ? [...(t.values ?? [])] : kind === 'struct' ? (t.fields ?? []).map((f) => `${f.name} : ${typeName(f.typeId)}`) : []
    return { name: t.name, kind, shape, usedBy: sorted(used.get(t.id) ?? []) }
  })
  const exceptions = workspace.exceptions.map(
    (x): ExceptionEntry => ({
      name: x.name,
      note: x.note || NONE,
      thrownBy: sorted(workspace.resources.all.filter((r) => r.definition?.exceptionIds.includes(x.id)).map((r) => r.name)),
    }),
  )
  return { types: types.sort(byName), exceptions: exceptions.sort(byName) }
}

// Keeps what matches the query in its name, note, shape or usage, ignoring case. An empty query keeps everything.
export function filterCatalog(catalog: Catalog, query: string): Catalog {
  const q = query.trim().toLowerCase()
  const hit = (...texts: string[]): boolean => !q || texts.some((t) => t.toLowerCase().includes(q))
  return {
    types: catalog.types.filter((t) => hit(t.name, t.kind, ...t.shape, ...t.usedBy)),
    exceptions: catalog.exceptions.filter((x) => hit(x.name, x.note, ...x.thrownBy)),
  }
}

// A line of text cut into plain pieces and type names; name is set only on a piece that names a known type.
export type LinePart = { text: string; name?: string }

// Cuts the type text of a catalog line ("name : T | U", or "field f of T" in a Used-by list) into parts. Only the type text is searched, so a field named like a type is not a link.
export function splitTypeText(line: string, known: ReadonlySet<string>): LinePart[] {
  const m = /^(.* : |field \S+ of )(.*)$/.exec(line)
  if (!m) return [{ text: line }]
  const parts: LinePart[] = [{ text: m[1] }]
  for (const piece of m[2].split(/(\w+)/)) {
    if (piece) parts.push(known.has(piece) ? { text: piece, name: piece } : { text: piece })
  }
  return parts
}
