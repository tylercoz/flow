// Pure comparison of our `calls` links with the function references rust-analyzer's SCIP index resolved.
import type { FactList, FactNode } from '../../src/facts/types'
import { isFnSymbol, lastDescriptor, type ScipDocument } from './scip'

export interface ScipCall { readonly caller: string; readonly target: string | null; readonly external: boolean; readonly targetName: string; readonly file: string; readonly line: number; readonly symbol: string }

const isFn = (n: FactNode): boolean => n.kind === 'function' || n.kind === 'method'

/** The innermost function or method node whose lines hold the position. */
export function enclosingFn(fns: readonly FactNode[], file: string, line: number): FactNode | undefined {
  let best: FactNode | undefined
  for (const n of fns) {
    if (n.file !== file || line < n.lines[0] || line > n.lines[1]) continue
    const size = n.lines[1] - n.lines[0]
    const bestSize = best ? best.lines[1] - best.lines[0] : Infinity
    // The same source file can be read twice (a test target that #[path]-includes src files): prefer the crate's own copy.
    if (size < bestSize || (size === bestSize && best?.id.includes('#target') && !n.id.includes('#target'))) best = n
  }
  return best
}

export interface ScipCalls {
  readonly calls: ScipCall[]
  /** Function references outside any function node of ours (a const initializer, a nested fn). */
  readonly outside: number
}

/** Every reference to an in-crate function or method symbol, with the function node it sits in. */
export function scipCalls(docs: readonly ScipDocument[], list: FactList): ScipCalls {
  const fns = list.nodes.filter(isFn)
  // A symbol's definition place tells which of our nodes it is.
  const nodeOf = new Map<string, string | null>()
  for (const d of docs) {
    for (const o of d.occurrences) {
      if (!o.isDefinition || !isFnSymbol(o.symbol)) continue
      const name = lastDescriptor(o.symbol)?.name
      const at = fns.filter((n) => n.file === d.path && n.name === name && o.line >= n.lines[0] && o.line <= n.lines[1])
      at.sort((a, b) => a.lines[1] - a.lines[0] - (b.lines[1] - b.lines[0]) || Number(a.id.includes('#target')) - Number(b.id.includes('#target')))
      nodeOf.set(o.symbol, at[0]?.id ?? null)
    }
  }
  const calls: ScipCall[] = []
  let outside = 0
  for (const d of docs) {
    for (const o of d.occurrences) {
      if (o.isDefinition || !isFnSymbol(o.symbol)) continue
      const caller = enclosingFn(fns, d.path, o.line)
      if (!caller) { outside++; continue }
      calls.push({ caller: caller.id, target: nodeOf.get(o.symbol) ?? null, external: !nodeOf.has(o.symbol), targetName: lastDescriptor(o.symbol)?.name ?? '', file: d.path, line: o.line, symbol: o.symbol })
    }
  }
  return { calls, outside }
}

export type Verdict = 'correct' | 'wrong' | 'wrong, scip says trait method or nested fn' | 'wrong, scip says outside the crate' | 'unverifiable'
export interface LinkVerdict { readonly from: string; readonly to: string; readonly file: string; readonly line: number; readonly certainty: string; readonly verdict: Verdict; readonly scipTargets: string[] }

/** Judges each of our `calls` links against the SCIP references on the same file and line. */
export function judgeLinks(list: FactList, scip: readonly ScipCall[]): LinkVerdict[] {
  const at = new Map<string, ScipCall[]>()
  for (const c of scip) at.set(`${c.file}:${c.line}`, [...(at.get(`${c.file}:${c.line}`) ?? []), c])
  return list.links.filter((l) => l.kind === 'calls').map((l) => {
    const here = at.get(`${l.file}:${l.line}`) ?? []
    const base = { from: l.from, to: l.to, file: l.file, line: l.line, certainty: l.certainty, scipTargets: [...new Set(here.map((c) => c.target ?? `(${c.external ? 'outside: ' : ''}${c.targetName})`))] }
    if (here.length === 0) return { ...base, verdict: 'unverifiable' as const }
    if (here.some((c) => c.target === l.to)) return { ...base, verdict: 'correct' as const }
    if (here.some((c) => c.target !== null)) return { ...base, verdict: 'wrong' as const }
    return { ...base, verdict: here.some((c) => !c.external) ? ('wrong, scip says trait method or nested fn' as const) : ('wrong, scip says outside the crate' as const) }
  })
}

export interface Recall { readonly pairs: number; readonly found: number; readonly foundProven: number; readonly missing: ScipCall[]; readonly lines: number; readonly linesFound: number; /** Pairs whose caller is in the crate's own src (not a tests#target node). */ readonly srcPairs: number; readonly srcFound: number }

/** Of the SCIP caller to target pairs between nodes of ours, how many have a `calls` link of ours. */
export function recallOf(list: FactList, scip: readonly ScipCall[]): Recall {
  const ours = new Map<string, string>()
  const oursLine = new Set<string>()
  for (const l of list.links) {
    if (l.kind !== 'calls') continue
    if (ours.get(`${l.from}|${l.to}`) !== 'proven') ours.set(`${l.from}|${l.to}`, l.certainty)
    oursLine.add(`${l.from}|${l.to}|${l.file}:${l.line}`)
  }
  const seen = new Set<string>()
  const seenLine = new Set<string>()
  const missing: ScipCall[] = []
  let found = 0
  let foundProven = 0
  let linesFound = 0
  let srcPairs = 0
  let srcFound = 0
  for (const c of scip) {
    if (c.target === null) continue
    const k = `${c.caller}|${c.target}`
    const kl = `${k}|${c.file}:${c.line}`
    if (!seenLine.has(kl)) { seenLine.add(kl); if (oursLine.has(kl)) linesFound++ }
    if (seen.has(k)) continue
    seen.add(k)
    const cert = ours.get(k)
    const src = !c.caller.includes('#target')
    if (src) { srcPairs++; if (cert) srcFound++ }
    if (cert) { found++; if (cert === 'proven') foundProven++ } else missing.push(c)
  }
  return { pairs: seen.size, found, foundProven, missing, lines: seenLine.size, linesFound, srcPairs, srcFound }
}
