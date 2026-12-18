// How many members a Directory or Library shows on the canvas; the MembersDialog lists all of them.
export const MEMBER_PREVIEW_LIMIT = 5

// Takes names of members that still exist; the caller resolves ids so this stays free of the domain.
export function memberPreview(names: readonly string[], limit = MEMBER_PREVIEW_LIMIT): { shown: readonly string[]; more: number } {
  return { shown: names.slice(0, limit), more: Math.max(0, names.length - limit) }
}
