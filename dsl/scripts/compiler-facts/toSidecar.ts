import type { Sidecar } from '../../src/compilerfacts/sidecar'
import type { ScipCall } from '../verify-rust/links'

/** SCIP function references (from `scipCalls`) to the sidecar's string-table form. */
export function toSidecar(calls: readonly ScipCall[], meta: Pick<Sidecar, 'tool' | 'crate'>): Sidecar {
  const ids: string[] = []
  const files: string[] = []
  const index = (table: string[], map: Map<string, number>, s: string): number => {
    let i = map.get(s)
    if (i === undefined) { i = table.length; table.push(s); map.set(s, i) }
    return i
  }
  const idIx = new Map<string, number>()
  const fileIx = new Map<string, number>()
  const seen = new Set<string>()
  const out: [number, number, number, number][] = []
  const opaque: [number, number][] = []
  for (const c of calls) {
    const key = `${c.caller}|${c.target}|${c.file}:${c.line}`
    if (seen.has(key)) continue
    seen.add(key)
    if (c.target === null) opaque.push([index(files, fileIx, c.file), c.line])
    else out.push([index(ids, idIx, c.caller), index(ids, idIx, c.target), index(files, fileIx, c.file), c.line])
  }
  // The same file and line can repeat; one entry is enough.
  const unique = [...new Map(opaque.map((o) => [`${o[0]}:${o[1]}`, o])).values()]
  return { format: 1, ...meta, ids, files, calls: out, opaque: unique }
}
