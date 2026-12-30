import type { FactLink, FactList, FactNode, LanguageProfile, Visibility } from '../facts/types'

// Chart settings from dsl/docs/code-model.md section 4. Applying them never changes the facts.
export interface HideSettings {
  readonly kinds: readonly string[] | null // null: show every kind
  readonly opened: string | null // node whose inside is shown; null: the root
  readonly depth: number | null // levels below the opened node; null: no limit
  readonly hidePrivate: boolean
  readonly showCrateVisible: boolean // with hidePrivate: pub(crate) and pub(super) count as non-private, and keep their private module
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
  showCrateVisible: false,
  hideTests: true,
  collapsed: [],
  focus: null,
  hideApproximate: true,
}

/**
 * Returns a smaller list. A node is shown only when its parent is shown, so every output node
 * has its parent in the output. Links of a hidden node move to its nearest shown ancestor.
 */
export interface HidingResult {
  readonly list: FactList
  /** Per shown container: children that only the private rule hid. */
  readonly hiddenCounts: Record<string, number>
}

export function applyHiding(list: FactList, settings: HideSettings, profile: LanguageProfile): FactList {
  return applyHidingWithInfo(list, settings, profile).list
}

export function applyHidingWithInfo(list: FactList, settings: HideSettings, profile: LanguageProfile): HidingResult {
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

  // An impl has no visibility of its own: it takes its trait's (a trait impl is API when the trait is),
  // else its target type's. A public method of an impl takes the impl's. Without a resolvable target
  // in the crate it stays private.
  const implTargets = new Map<string, FactNode[]>()
  for (const l of list.links) {
    const to = l.kind === 'implements' ? byId.get(l.to) : undefined
    if (to && byId.get(l.from)?.kind === 'impl') implTargets.set(l.from, [...(implTargets.get(l.from) ?? []), to])
  }
  const effective = new Map<string, Visibility>()
  const visibilityOfNode = (n: FactNode): Visibility => {
    const cached = effective.get(n.id)
    if (cached) return cached
    effective.set(n.id, n.visibility) // guards a cycle
    let v = n.visibility
    if (n.kind === 'impl') {
      const targets = implTargets.get(n.id) ?? []
      const trait = targets.find((t) => t.kind === 'trait' || t.kind === profile.externalKind)
      const owner = trait ?? targets[0]
      if (owner) v = visibilityOfNode(owner)
    } else if (n.kind === 'method' && n.visibility === 'pub') {
      const impl = parentOf(n)
      if (impl?.kind === 'impl') v = visibilityOfNode(impl)
    }
    effective.set(n.id, v)
    return v
  }
  // pub(in path) is non-private on purpose: its reach is chosen by the author.
  const isPrivate = (n: FactNode): boolean => {
    const v = visibilityOfNode(n)
    return v === 'private' || (!settings.showCrateVisible && (v === 'pub(crate)' || v === 'pub(super)'))
  }
  const parentOf = (n: FactNode): FactNode | undefined => (n.parent === null ? undefined : byId.get(n.parent))
  const keptPrivate = new Set<string>()
  // Keeps the private nodes from start up to the root. A node on the way that its own facts hide
  // (kind, test, outside the opened node) ends the walk. Depth and collapse do not: a collapsed or
  // depth-cut module still stands for the public items inside it.
  const keepChain = (start: FactNode | undefined, onlyModules: boolean): boolean => {
    let added = false
    for (let n = start; n && n.id !== list.root; n = parentOf(n)) {
      if (!passesOwn(n)) break
      if (!isPrivate(n) || keptPrivate.has(n.id) || (onlyModules && n.kind !== 'module')) continue
      keptPrivate.add(n.id)
      added = true
    }
    return added
  }
  const passesOwn = (n: FactNode): boolean =>
    (!kinds || kinds.has(n.kind)) && !(settings.hideTests && n.isTest) && (n.parent !== null || n.kind === profile.externalKind) &&
    (!openedNode || openedPath.has(n.id) || levelsBelowOpened(n) !== null)
  // The module the user opened stays, with its ancestors, even when private: hiding it would empty it.
  // Only when the whole path survives the other own-fact rules, else the opened node is gone anyway.
  const openedExempt = openedNode !== undefined && [...openedPath].every((id) => id === list.root || passesOwn(byId.get(id)!))
  let memo = new Map<string, boolean>()
  const passes = (n: FactNode): boolean => { // every rule except the private one, parent included
    if (n.id === list.root) return true
    if (kinds && !kinds.has(n.kind)) return false
    if (settings.hideTests && n.isTest) return false
    if (n.parent === null) return n.kind === profile.externalKind
    if (!shown(byId.get(n.parent))) return false
    if (collapsed.has(n.parent)) return false
    if (openedNode && !openedPath.has(n.id)) {
      const below = levelsBelowOpened(n)
      if (below === null || (settings.depth !== null && below > settings.depth)) return false
    }
    return true
  }
  const shown = (n: FactNode | undefined): boolean => {
    if (!n) return false
    const cached = memo.get(n.id)
    if (cached !== undefined) return cached
    const hiddenAsPrivate = settings.hidePrivate && isPrivate(n) && n.id !== list.root && !(openedExempt && openedPath.has(n.id)) && !keptPrivate.has(n.id)
    const result = !hiddenAsPrivate && passes(n)
    memo.set(n.id, result)
    return result
  }

  // A private node stays when a shown, non-private node links to it. An imports link (`pub use`
  // makes no node) also keeps every private module above its target, so the re-export is
  // reachable. Growing keptPrivate can show more parents, so repeat until nothing is added.
  // Only a target that passes every other rule keeps its modules, else they would show empty.
  for (let grew = settings.hidePrivate; grew; ) {
    grew = false
    memo = new Map()
    if (settings.showCrateVisible) {
      for (const n of list.nodes) {
        const p = parentOf(n)
        if (p?.kind === 'module' && (visibilityOfNode(n) === 'pub(crate)' || visibilityOfNode(n) === 'pub(super)') && passesOwn(n)) grew = keepChain(p, true) || grew
      }
    }
    for (const l of links) {
      const to = byId.get(l.to)
      const from = byId.get(l.from)
      if (!to || !from || l.from === l.to || isPrivate(from) || !shown(from)) continue
      if (l.kind === 'imports') {
        grew = keepChain(to, false) || grew
      } else if (isPrivate(to) && !keptPrivate.has(to.id) && passes(to)) {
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

  const hiddenCounts: Record<string, number> = {}
  for (const n of list.nodes) {
    if (n.parent === null || !keep.has(n.parent) || keep.has(n.id)) continue
    if (settings.hidePrivate && isPrivate(n) && !keptPrivate.has(n.id) && passes(n)) hiddenCounts[n.parent] = (hiddenCounts[n.parent] ?? 0) + 1
  }
  return { list: { ...list, nodes: list.nodes.filter((n) => keep.has(n.id)), links: folded }, hiddenCounts }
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
