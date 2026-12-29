import type { NewConfigEntry } from '../domain/ConfigEntry'
// Enter in a key field inserts an empty entry after `index`. On a last row whose key is still empty nothing is added,
// so repeated Enter does not pile up blank rows.
export function nextAfterEnter<T extends NewConfigEntry>(entries: readonly T[], index: number): { entries: NewConfigEntry[]; focusIndex: number } {
  if (index === entries.length - 1 && entries[index].key === '') return { entries: [...entries], focusIndex: index }
  const next: NewConfigEntry[] = [...entries]
  next.splice(index + 1, 0, { key: '', typeIds: [], note: '' })
  return { entries: next, focusIndex: index + 1 }
}
// Entries without a section come first (section ''), then sections in order of first appearance.
// `index` is the entry's position in the original list, so edits update the right row.
export function groupBySection<T extends { section?: string }>(entries: readonly T[]): { section: string; items: { entry: T; index: number }[] }[] {
  const groups = new Map<string, { section: string; items: { entry: T; index: number }[] }>()
  groups.set('', { section: '', items: [] })
  entries.forEach((entry, index) => {
    const section = entry.section ?? ''
    if (!groups.has(section)) groups.set(section, { section, items: [] })
    groups.get(section)!.items.push({ entry, index })
  })
  return [...groups.values()].filter((g) => g.items.length > 0)
}
// Marks an entry whose key equals an Environment Variable name (case-sensitive, trimmed) and clears a stale mark.
export function matchEnvVariable<T extends NewConfigEntry>(entries: readonly T[], envVariables: readonly { id: string; name: string }[]): T[] {
  return entries.map((entry) => {
    const id = envVariables.find((v) => v.name === entry.key.trim())?.id
    if (id === entry.definesEnvVariableId) return entry
    const next = { ...entry }
    if (id) next.definesEnvVariableId = id
    else delete next.definesEnvVariableId
    return next
  })
}
