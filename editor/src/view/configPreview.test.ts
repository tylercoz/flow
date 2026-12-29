import { describe, expect, it } from 'vitest'
import type { ConfigEntry } from '../domain/ConfigEntry'
import { previewSummary } from './configPreview'

const entries = (n: number): ConfigEntry[] =>
  Array.from({ length: n }, (_, i) => ({ id: `e${i}`, key: `k${i}`, typeIds: [], note: '' }))

describe('previewSummary', () => {
  it.each([
    [0, '0 entries'],
    [1, '1 entry'],
    [3, '3 entries'],
    [7, '7 entries'],
  ])('shows a count for %i entries while the preview is off', (n, text) => {
    expect(previewSummary(entries(n), false)).toEqual({ kind: 'count', text })
  })

  it.each([0, 1, 3, 7])('returns the %i entries while the preview is on', (n) => {
    const list = entries(n)
    expect(previewSummary(list, true)).toEqual({ kind: 'entries', entries: list })
  })
})
