import type { FactList } from '../facts/types'
import { DEFAULT_HIDE_SETTINGS, type HideSettings } from '../hiding/applyHiding'

/**
 * Saved settings made safe for the crate as read now: missing fields take the default, and ids the crate no longer has
 * (files changed since the save) are dropped, so an unknown opened level falls back to the root.
 */
export function restoreSettings(list: FactList, saved: Partial<HideSettings> | null): HideSettings {
  if (!saved) return DEFAULT_HIDE_SETTINGS
  const ids = new Set(list.nodes.map((n) => n.id))
  const s = { ...DEFAULT_HIDE_SETTINGS, ...saved }
  return {
    ...s,
    opened: s.opened !== null && ids.has(s.opened) ? s.opened : null,
    collapsed: s.collapsed.filter((id) => ids.has(id)),
    focus: s.focus && ids.has(s.focus.id) ? s.focus : null,
  }
}
