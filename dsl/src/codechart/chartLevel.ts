import type { FactLink, FactList, FactNode, LanguageProfile } from '../facts/types'
import type { LevelInput, NodeSizeFn } from '../codelayout/types'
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

/**
 * One chart level from an already hidden list: the owner's children, with every link moved up to
 * the child that contains each end. Links inside one child, or leaving the level, are dropped.
 */
export function levelOf(hidden: FactList, ownerId: string): LevelInput {
  const nodes = hidden.nodes.filter((n) => n.parent === ownerId)
  // External nodes have no parent; they belong to every level as grey leaves.
  const externals = hidden.nodes.filter((n) => n.parent === null && n.id !== hidden.root)
  const level = [...nodes, ...externals]
  const byId = new Map(hidden.nodes.map((n) => [n.id, n]))
  const inLevel = new Set(level.map((n) => n.id))
  const up = (id: string): string | null => {
    for (let n = byId.get(id); n; n = n.parent === null ? undefined : byId.get(n.parent)) if (inLevel.has(n.id)) return n.id
    return null
  }
  const merged = new Map<string, FactLink>()
  for (const l of hidden.links) {
    const from = up(l.from)
    const to = up(l.to)
    if (from === null || to === null || from === to) continue
    const key = JSON.stringify([from, to, l.kind])
    const prev = merged.get(key)
    if (!prev) {
      merged.set(key, { ...l, from, to })
      continue
    }
    merged.set(key, {
      ...prev,
      certainty: prev.certainty === 'approximate' && l.certainty === 'approximate' ? 'approximate' : 'proven',
      count: (prev.count ?? 1) + (l.count ?? 1),
    })
  }
  return { nodes: level, links: [...merged.values()] }
}

const CHAR_PX = 8
/** Node box size from its text, so layout can run before anything is drawn. */
export const nodeSize: NodeSizeFn = (node) => {
  const text = Math.max(node.name.length + 4, node.kind.length + 8)
  const external = node.parent === null
  return { width: Math.max(external ? 90 : 130, text * CHAR_PX + 24), height: external ? 36 : 58 }
}

export function visibilityClass(v: FactNode['visibility']): 'public' | 'scoped' | 'private' {
  return v === 'pub' ? 'public' : v === 'private' ? 'private' : 'scoped'
}
