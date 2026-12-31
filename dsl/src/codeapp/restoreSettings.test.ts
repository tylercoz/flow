import { describe, expect, it } from 'vitest'
import type { FactList } from '../facts/types'
import { DEFAULT_HIDE_SETTINGS } from '../hiding/applyHiding'
import { restoreSettings } from './restoreSettings'

const list = { language: 'rust', root: 'c', nodes: ['c', 'c::a', 'c::a::f'].map((id) => ({ id })), links: [], problems: [] } as unknown as FactList

describe('restoreSettings', () => {
  it('gives the defaults when nothing was saved', () => {
    expect(restoreSettings(list, null)).toEqual(DEFAULT_HIDE_SETTINGS)
  })
  it('keeps the opened level and the settings when the crate still has those ids', () => {
    const saved = { ...DEFAULT_HIDE_SETTINGS, opened: 'c::a', hidePrivate: true, collapsed: ['c::a::f'], focus: { id: 'c::a::f', n: 1 } }
    expect(restoreSettings(list, saved)).toEqual(saved)
  })
  it('falls back to the root and drops ids the crate no longer has', () => {
    const saved = { ...DEFAULT_HIDE_SETTINGS, opened: 'c::gone', hidePrivate: true, collapsed: ['c::gone', 'c::a'], focus: { id: 'c::gone', n: 2 } }
    expect(restoreSettings(list, saved)).toEqual({ ...saved, opened: null, collapsed: ['c::a'], focus: null })
  })
  it('fills fields added since the save with their defaults', () => {
    expect(restoreSettings(list, { hidePrivate: true }).hideTests).toBe(DEFAULT_HIDE_SETTINGS.hideTests)
  })
})
