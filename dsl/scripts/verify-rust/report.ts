// Markdown tables from the per-crate results. Pure, so a test can read them.
import { ITEM_KINDS, REASONS } from './items'

export interface KindResult {
  both: number
  rustdocOnly: Record<string, number>
  oursOnly: Record<string, number>
  visCompared: number
  visDisagree: number
}
export interface LinkResult {
  scipRefs: number
  scipTargetNotNode: number
  ourCalls: number
  all: Record<string, number>
  proven: Record<string, number>
  approximate: Record<string, number>
  pairs: Record<'all' | 'proven' | 'approximate', { links: number; right: number }>
  recall: { pairs: number; found: number; foundProven: number; lines: number; linesFound: number; srcPairs: number; srcFound: number }
  worst: string[]
  missing: string[]
}
export interface CrateResult {
  crate: string
  ourNodes: number
  items: { kinds: Record<string, KindResult>; samples: Record<string, string[]> } | null
  links: LinkResult | null
}

export const pct = (a: number, b: number): string => (b === 0 ? 'n/a' : `${((100 * a) / b).toFixed(1)}%`)
const sum = (o: Record<string, number>): number => Object.values(o).reduce((a, b) => a + b, 0)
const row = (cells: (string | number)[]): string => `| ${cells.join(' | ')} |`
const table = (head: string[], rows: (string | number)[][]): string => [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n')

/** Totals over all kinds of one crate. */
export function itemTotals(r: CrateResult): { both: number; rOnly: number; oOnly: number; rDefect: number; oDefect: number; vis: number; visBad: number } {
  const t = { both: 0, rOnly: 0, oOnly: 0, rDefect: 0, oDefect: 0, vis: 0, visBad: 0 }
  for (const k of Object.values(r.items?.kinds ?? {})) {
    t.both += k.both
    t.rOnly += sum(k.rustdocOnly)
    t.oOnly += sum(k.oursOnly)
    t.rDefect += k.rustdocOnly['real parser defect'] ?? 0
    t.oDefect += k.oursOnly['real parser defect'] ?? 0
    t.vis += k.visCompared
    t.visBad += k.visDisagree
  }
  return t
}

/** Items the compiler sees and we match, over everything the compiler sees. */
export function itemRecall(r: CrateResult): string {
  const t = itemTotals(r)
  return pct(t.both, t.both + t.rOnly)
}

export function formatSummary(results: readonly CrateResult[]): string {
  const items = table(
    ['crate', 'rustdoc items', 'both', 'rustdoc-only (defect)', 'ours-only (defect)', 'rustdoc items we have', 'visibility agrees'],
    results.filter((r) => r.items).map((r) => {
      const t = itemTotals(r)
      return [r.crate, t.both + t.rOnly, t.both, `${t.rOnly} (${t.rDefect})`, `${t.oOnly} (${t.oDefect})`, itemRecall(r), pct(t.vis - t.visBad, t.vis)]
    }),
  )
  const TRAIT = 'wrong, scip says trait method or nested fn'
  const OUTSIDE = 'wrong, scip says outside the crate'
  const links = table(
    ['crate', 'our calls', 'correct', 'wrong node', 'trait method', 'outside crate', 'unverifiable', 'precision', 'proven', 'approx.', 'precision without trait method', 'scip pairs', 'recall', 'recall proven', 'recall in src'],
    results.filter((r) => r.links).map((r) => {
      const l = r.links!
      const wrongs = (c: Record<string, number>): number => (c.wrong ?? 0) + (c[TRAIT] ?? 0) + (c[OUTSIDE] ?? 0)
      const prec = (c: Record<string, number>): string => pct(c.correct ?? 0, (c.correct ?? 0) + wrongs(c))
      const lenient = pct(l.all.correct ?? 0, (l.all.correct ?? 0) + (l.all.wrong ?? 0) + (l.all[OUTSIDE] ?? 0))
      return [r.crate, l.ourCalls, l.all.correct ?? 0, l.all.wrong ?? 0, l.all[TRAIT] ?? 0, l.all[OUTSIDE] ?? 0, l.all.unverifiable ?? 0, prec(l.all), prec(l.proven), prec(l.approximate), lenient, l.recall.pairs, pct(l.recall.found, l.recall.pairs), pct(l.recall.foundProven, l.recall.pairs), pct(l.recall.srcFound, l.recall.srcPairs)]
    }),
  )
  return `### Items\n\n${items}\n\n### Calls\n\n${links}\n`
}

export function formatCrate(r: CrateResult): string {
  const out: string[] = [`## ${r.crate}\n`]
  if (r.items) {
    const rows = ITEM_KINDS.map((k) => {
      const v = r.items!.kinds[k]
      const cell = (o: Record<string, number>): string => REASONS.map((x) => o[x] ?? 0).join(' / ')
      return [k, v.both, sum(v.rustdocOnly), cell(v.rustdocOnly), sum(v.oursOnly), cell(v.oursOnly), `${v.visCompared - v.visDisagree}/${v.visCompared}`]
    })
    out.push(table(['kind', 'both', 'rustdoc-only', 'cfg / macro / test / fn body / omits / defect', 'ours-only', 'cfg / macro / test / fn body / omits / defect', 'visibility agrees'], rows))
    for (const [k, list] of Object.entries(r.items.samples)) out.push(`\n**${k}**\n\n${list.map((s) => `- ${s}`).join('\n')}`)
  }
  if (r.links) {
    out.push(`\nCalls: ${r.links.ourCalls} ours, ${r.links.scipRefs} SCIP references; first wrong links:\n\n${r.links.worst.map((s) => `- ${s}`).join('\n')}`)
    out.push(`\nCalls SCIP sees and we lack:\n\n${r.links.missing.map((s) => `- ${s}`).join('\n')}`)
  }
  return out.join('\n')
}
