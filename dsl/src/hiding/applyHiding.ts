import type { FactLink, FactList, FactNode, LanguageProfile } from '../facts/types'

// Chart settings from dsl/docs/code-model.md section 4. Applying them never changes the facts.
export interface HideSettings {
  readonly kinds: readonly string[] | null // null: show every kind
  readonly opened: string | null // node whose inside is shown; null: the root
  readonly depth: number | null // levels below the opened node; null: no limit
  readonly hidePrivate: boolean
  readonly hideTests: boolean
  readonly collapsed: readonly string[] // node ids whose children fold into them
  readonly focus: { readonly id: string; readonly n: number } | null // neighbours(id, n)
  readonly hideApproximate: boolean // plan review F7: approximate links are noisy, so hidden by default
}

export const DEFAULT_HIDE_SETTINGS: HideSettings = {
  kinds: null,
  opened: null,
  depth: null,
  hidePrivate: false,
  hideTests: true,
  collapsed: [],
  focus: null,
  hideApproximate: true,
}

/**
 * Returns a smaller list. A node is shown only when its parent is shown, so every output node
 * has its parent in the output. Links of a hidden node move to its nearest shown ancestor.
 */
export function applyHiding(list: FactList, settings: HideSettings, profile: LanguageProfile): FactList {
  const byId = new Map<string, FactNode>(list.nodes.map((n) => [n.id, n]))
  const kinds = settings.kinds === null ? null : new Set(settings.kinds)
  const collapsed = new Set(settings.collapsed)
  const links = settings.hideApproximate ? list.links.filter((l) => l.certainty !== 'approximate') : list.links

  const openedNode = settings.opened === null ? undefined : byId.get(settings.opened)
  const openedPath = new Set<string>() // opened node and its ancestors
  for (let n = openedNode; n; n = n.parent === null ? undefined : byId.get(n.parent)) openedPath.add(n.id)
  const levelsBelowOpened = (n: FactNode): number | null => {
    for (let steps = 0, cur: FactNode | undefined = n; cur; cur = cur.parent === null ? undefined : byId.get(cur.parent), steps++) {
      if (openedNode && cur.id === openedNode.id) return steps
    }
    return null
  }

  const keptPrivate = new Set<string>()
  let memo = new Map<string, boolean>()
  const passesAlone = (n: FactNode, ignoreDepth = false): boolean => { // every rule except the private one and the parent's
    if (n.id === list.root) return true
    if (kinds && !kinds.has(n.kind)) return false
    if (settings.hideTests && n.isTest) return false
    if (n.parent === null) return n.kind === profile.externalKind
    if (collapsed.has(n.parent)) return false
    if (openedNode && !openedPath.has(n.id)) {
      const below = levelsBelowOpened(n)
      if (below === null || (!ignoreDepth && settings.depth !== null && below > settings.depth)) return false
    }
    return true
  }
  const passes = (n: FactNode): boolean => passesAlone(n) && (n.parent === null || shown(byId.get(n.parent)))
  const shown = (n: FactNode | undefined): boolean => {
    if (!n) return false
    const cached = memo.get(n.id)
    if (cached !== undefined) return cached
    const hiddenAsPrivate = settings.hidePrivate && n.visibility === 'private' && n.id !== list.root && !keptPrivate.has(n.id)
    const result = !hiddenAsPrivate && passes(n)
    memo.set(n.id, result)
    return result
  }

  // A private node stays when a shown, non-private node links to it, or when a child would show
  // and is non-private or kept itself (depth aside: a private module holding re-exported pub types). Growing
  // keptPrivate can show more nodes, so repeat until nothing is added.
  for (let grew = settings.hidePrivate; grew; ) {
    grew = false
    memo = new Map()
    for (const c of list.nodes) {
      const p = c.parent === null ? undefined : byId.get(c.parent)
      if (!p || p.visibility !== 'private' || keptPrivate.has(p.id) || p.id === list.root) continue
      if ((c.visibility !== 'private' || keptPrivate.has(c.id)) && passesAlone(c, true) && passesAlone(p)) {
        keptPrivate.add(p.id)
        grew = true
      }
    }
    for (const l of links) {
      const to = byId.get(l.to)
      const from = byId.get(l.from)
      if (!to || !from || to.visibility !== 'private' || keptPrivate.has(to.id) || l.from === l.to) continue
      if (from.visibility !== 'private' && shown(from) && passes(to)) {
        keptPrivate.add(to.id)
        grew = true
      }
    }
  }
  memo = new Map()

  const nearestShown = (id: string): string | null => {
    for (let n = byId.get(id); n; n = n.parent === null ? undefined : byId.get(n.parent)) if (shown(n)) return n.id
    return null
  }

  let folded = foldLinks(links, nearestShown)
  let keep = new Set(list.nodes.filter((n) => shown(n)).map((n) => n.id))

  const center = settings.focus ? nearestShown(settings.focus.id) : null
  if (settings.focus && center) {
    const ball = neighbourhood(center, settings.focus.n, folded)
    keep = new Set<string>()
    for (const id of ball) for (let n = byId.get(id); n && !keep.has(n.id); n = n.parent === null ? undefined : byId.get(n.parent)) keep.add(n.id)
    keep.add(list.root)
    folded = folded.filter((l) => keep.has(l.from) && keep.has(l.to))
  }

  return { ...list, nodes: list.nodes.filter((n) => keep.has(n.id)), links: folded }
}

function foldLinks(links: readonly FactLink[], resolve: (id: string) => string | null): FactLink[] {
  const merged = new Map<string, FactLink>()
  for (const l of links) {
    const from = resolve(l.from)
    const to = resolve(l.to)
    if (from === null || to === null || from === to) continue
    const key = JSON.stringify([from, to, l.kind])
    const prev = merged.get(key)
    if (!prev) {
      merged.set(key, from === l.from && to === l.to ? l : { ...l, from, to })
      continue
    }
    const count = (prev.count ?? 1) + (l.count ?? 1)
    const certainty = prev.certainty === 'approximate' && l.certainty === 'approximate' ? 'approximate' : 'proven'
    merged.set(key, { ...prev, certainty, count })
  }
  return [...merged.values()]
}

/** Ids within n links of start, both directions. */
function neighbourhood(start: string, n: number, links: readonly FactLink[]): Set<string> {
  const seen = new Set([start])
  let edge = [start]
  for (let step = 0; step < n && edge.length > 0; step++) {
    const next: string[] = []
    for (const l of links) {
      for (const [a, b] of [[l.from, l.to], [l.to, l.from]] as const) {
        if (edge.includes(a) && !seen.has(b)) {
          seen.add(b)
          next.push(b)
        }
      }
    }
    edge = next
  }
  return seen
}
