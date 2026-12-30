// Ids are built from the module path, never from lines (code-model.md section 2).

export function buildId(parentId: string, name: string, separator = '::'): string {
  return parentId + separator + name
}

/** Impl ids use `<Type>` or `<Type as Trait>`, source text with spaces removed. */
export function implName(target: string, trait?: string | null): string {
  const t = target.replace(/\s+/g, '')
  return trait ? `<${t} as ${trait.replace(/\s+/g, '')}>` : `<${t}>`
}

/** Later duplicates get `#2`, `#3`, in input order. Output ids are always unique. */
export function dedupeIds(ids: readonly string[]): string[] {
  const used = new Set<string>()
  const counts = new Map<string, number>()
  return ids.map((id) => {
    let n = counts.get(id) ?? 0
    let out: string
    do {
      n += 1
      out = n === 1 ? id : `${id}#${n}`
    } while (used.has(out))
    counts.set(id, n)
    used.add(out)
    return out
  })
}

/** Folder read order differs per browser; sort before parsing so #2 suffixes are stable. */
export function sortPaths(paths: readonly string[]): string[] {
  return paths.map((p) => p.replace(/\\/g, '/')).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
}
