import type { FactLink, FactList } from '../facts/types'
import type { Sidecar } from './sidecar'

export interface MergeStats {
  /** Calls the compiler resolved that we had no link for: added as proven. */
  readonly added: number
  /** Links we had (approximate) that the compiler confirmed. */
  readonly upgraded: number
  /** Approximate links the compiler contradicts on the same file and line. */
  readonly dropped: number
  /** Sidecar calls naming a node this list does not have. */
  readonly unknown: number
}

/**
 * Applies compiler facts to a fact list. Nodes are never touched; only `calls` links change.
 * Merging the same sidecar again changes nothing.
 */
export function mergeCompilerFacts(list: FactList, sidecar: Sidecar): { list: FactList; stats: MergeStats } {
  const nodeIds = new Set(list.nodes.map((n) => n.id))
  const at = (file: string, line: number): string => `${file}:${line}`
  const resolved = new Map<string, Set<string>>() // file:line to the callee ids the compiler resolved there
  const calls: { from: string; to: string; file: string; line: number }[] = []
  let unknown = 0
  const seen = new Set<string>()
  for (const [f, t, fi, line] of sidecar.calls) {
    const call = { from: sidecar.ids[f], to: sidecar.ids[t], file: sidecar.files[fi], line }
    if (!nodeIds.has(call.from) || !nodeIds.has(call.to)) { unknown++; continue }
    const key = `${call.from}|${call.to}|${at(call.file, line)}`
    if (seen.has(key)) continue
    seen.add(key)
    calls.push(call)
    const there = resolved.get(at(call.file, line)) ?? new Set<string>()
    there.add(call.to)
    resolved.set(at(call.file, line), there)
  }
  const opaque = new Set(sidecar.opaque.map(([fi, line]) => at(sidecar.files[fi], line)))

  let upgraded = 0
  let dropped = 0
  const have = new Set<string>()
  const links: FactLink[] = []
  for (const l of list.links) {
    if (l.kind !== 'calls') { links.push(l); continue }
    const place = at(l.file, l.line)
    if (l.certainty === 'approximate') {
      if (resolved.get(place)?.has(l.to)) {
        upgraded++
        links.push({ ...l, certainty: 'proven', source: 'scip' })
        have.add(`${l.from}|${l.to}|${place}`)
        continue
      }
      if (resolved.has(place) || opaque.has(place)) { dropped++; continue }
    }
    links.push(l)
    have.add(`${l.from}|${l.to}|${place}`)
  }
  let added = 0
  for (const c of calls) {
    if (have.has(`${c.from}|${c.to}|${at(c.file, c.line)}`)) continue
    added++
    links.push({ from: c.from, to: c.to, kind: 'calls', certainty: 'proven', file: c.file, line: c.line, source: 'scip' })
  }
  return { list: { ...list, links }, stats: { added, upgraded, dropped, unknown } }
}
