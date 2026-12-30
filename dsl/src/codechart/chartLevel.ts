import type { FactList, FactNode, LanguageProfile } from '../facts/types'
import type { HideSettings } from '../hiding/applyHiding'

// Pure helpers between the chart controls and applyHiding. Each returns a new settings object.

export function toggleKind(s: HideSettings, kind: string, all: readonly string[]): HideSettings {
  const current = s.kinds ?? all
  const next = current.includes(kind) ? current.filter((k) => k !== kind) : [...current, kind]
  // Every kind ticked is the same as no filter, so the saved state stays canonical.
  return { ...s, kinds: all.every((k) => next.includes(k)) ? null : next }
}

export function setDepth(s: HideSettings, text: string): HideSettings {
  const n = Number.parseInt(text, 10)
  return { ...s, depth: Number.isFinite(n) && n >= 0 ? n : null }
}

export function toggleCollapsed(s: HideSettings, id: string): HideSettings {
  return { ...s, collapsed: s.collapsed.includes(id) ? s.collapsed.filter((c) => c !== id) : [...s.collapsed, id] }
}

export function setFocus(s: HideSettings, id: string | null, n: number): HideSettings {
  return { ...s, focus: id === null ? null : { id, n: Math.max(0, Math.floor(n)) } }
}

export function setFocusCount(s: HideSettings, n: number): HideSettings {
  return s.focus ? setFocus(s, s.focus.id, n) : s
}

export function openLevel(s: HideSettings, id: string | null): HideSettings {
  return { ...s, opened: id }
}

/** The container shown now: the opened node, else the root. */
export function levelOwner(list: FactList, s: HideSettings): FactNode | undefined {
  return list.nodes.find((n) => n.id === (s.opened ?? list.root))
}

/** Where Back goes: the parent of the opened node, or null (the root) when none. */
export function parentLevel(list: FactList, s: HideSettings): string | null {
  const owner = levelOwner(list, s)
  if (!owner || owner.id === list.root || owner.parent === null) return null
  return owner.parent === list.root ? null : owner.parent
}

export function canGoBack(list: FactList, s: HideSettings): boolean {
  const owner = levelOwner(list, s)
  return !!owner && owner.id !== list.root
}

/** Open button only for kinds whose profile says they have an inside. */
export function canOpen(node: FactNode, profile: LanguageProfile): boolean {
  return profile.kinds[node.kind]?.hasInside === true
}

export function visibilityClass(v: FactNode['visibility']): 'public' | 'scoped' | 'private' {
  return v === 'pub' ? 'public' : v === 'private' ? 'private' : 'scoped'
}
