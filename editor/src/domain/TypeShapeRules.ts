import { DomainError } from './DomainError'
import type { DataType } from './DataType'
import { reaches, type DiagramGraph } from './DiagramGraph'

// Struct fields form a graph between types; a struct that can reach itself would have infinite size.
export function checkStructs(types: readonly DataType[]): DomainError | null {
  const graph: DiagramGraph = new Map(types.map((t) => [t.id, t.kind === 'struct' ? (t.fields ?? []).map((f) => f.typeId) : []]))
  for (const t of types) {
    if (t.kind !== 'struct') continue
    // Starting from the field types, so a type reaching itself needs a real loop.
    if ((t.fields ?? []).some((f) => reaches(graph, f.typeId, t.id))) return new DomainError('TYPE_CYCLE', 'A struct cannot contain itself.')
  }
  return null
}
