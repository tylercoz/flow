/** Sorts by name, case-insensitive, with unnamed entries last. Stable; returns a new array. */
export function sortEntries<T extends { name: string }>(entries: readonly T[]): T[] {
  const key = (e: T) => e.name.toLowerCase()
  return [...entries].sort((a, b) => {
    if (a.name === '' || b.name === '') return Number(a.name === '') - Number(b.name === '')
    const [ka, kb] = [key(a), key(b)]
    return ka < kb ? -1 : ka > kb ? 1 : 0
  })
}
