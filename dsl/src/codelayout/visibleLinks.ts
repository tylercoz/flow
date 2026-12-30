import type { FactLink } from '../facts/types'

/** Link kinds left out until the user asks: one per import line, they bury the rest of the chart. */
export const NOISY_LINK_KINDS: readonly string[] = ['imports']

/** The links to lay out: those whose kind is not hidden. shown lists hidden kinds the user turned on. */
export function visibleLinks(links: readonly FactLink[], shown: readonly string[]): FactLink[] {
  return links.filter((l) => !NOISY_LINK_KINDS.includes(l.kind) || shown.includes(l.kind))
}
