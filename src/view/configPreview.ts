import type { ConfigEntry } from '../domain/ConfigEntry'

// How many entries a configuration shows on the canvas; the ConfigEntriesDialog lists all of them.
export const CONFIG_PREVIEW_LIMIT = 5

export type PreviewSummary = { kind: 'count'; text: string } | { kind: 'entries'; entries: readonly ConfigEntry[] }

// With the preview off a configuration shows only how many entries it holds.
export function previewSummary(entries: readonly ConfigEntry[], showPreview: boolean): PreviewSummary {
  if (!showPreview) return { kind: 'count', text: `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}` }
  return { kind: 'entries', entries }
}
