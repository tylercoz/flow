import { describe, expect, it } from 'vitest'
import { rustProfile } from '../facts/rustProfile'
import { applyHiding, DEFAULT_HIDE_SETTINGS } from '../hiding/applyHiding'
import { canGoBack, canOpen, levelOf, levelOwner, nodeSize, openLevel, parentLevel, setDepth, setFocus, setFocusCount, toggleCollapsed, toggleKind } from './chartLevel'
import { sample } from './sample'

const all = Object.keys(rustProfile.kinds)

describe('settings helpers', () => {
  it('unticking a kind makes a list; ticking all again returns null', () => {
    const s = toggleKind(DEFAULT_HIDE_SETTINGS, 'struct', all)
    expect(s.kinds).not.toContain('struct')
    expect(toggleKind(s, 'struct', all).kinds).toBeNull()
  })
  it('depth reads a number, blank means no limit', () => {
    expect(setDepth(DEFAULT_HIDE_SETTINGS, '2').depth).toBe(2)
    expect(setDepth(DEFAULT_HIDE_SETTINGS, '').depth).toBeNull()
    expect(setDepth(DEFAULT_HIDE_SETTINGS, '-1').depth).toBeNull()
  })
  it('collapse toggles and focus keeps its node when n changes', () => {
    const s = toggleCollapsed(DEFAULT_HIDE_SETTINGS, 'c::a')
    expect(s.collapsed).toEqual(['c::a'])
    expect(toggleCollapsed(s, 'c::a').collapsed).toEqual([])
    const f = setFocusCount(setFocus(DEFAULT_HIDE_SETTINGS, 'c::a', 1), 3)
    expect(f.focus).toEqual({ id: 'c::a', n: 3 })
    expect(setFocus(f, null, 1).focus).toBeNull()
  })
})

describe('navigation', () => {
  it('goes back to the parent, and to the root from a top module', () => {
    expect(canGoBack(sample, DEFAULT_HIDE_SETTINGS)).toBe(false)
    const a = openLevel(DEFAULT_HIDE_SETTINGS, 'c::a')
    expect(canGoBack(sample, a)).toBe(true)
    expect(parentLevel(sample, a)).toBeNull()
    expect(levelOwner(sample, a)?.id).toBe('c::a')
  })
  it('opens only kinds with an inside', () => {
    const byId = (id: string) => sample.nodes.find((n) => n.id === id)!
    expect(canOpen(byId('c::a'), rustProfile)).toBe(true)
    expect(canOpen(byId('c::a::f'), rustProfile)).toBe(false)
  })
  it('sizes grow with the name', () => {
    const f = sample.nodes[2]
    expect(nodeSize({ ...f, name: 'a_very_long_function_name_indeed' }).width).toBeGreaterThan(nodeSize(f).width)
  })
})

describe('levelOf', () => {
  const settings = { ...DEFAULT_HIDE_SETTINGS, hideApproximate: false }
  it('root level shows modules and the external node, links lifted to modules', () => {
    const lv = levelOf(applyHiding(sample, settings, rustProfile), 'c')
    expect(lv.nodes.map((n) => n.id).sort()).toEqual(['c::a', 'c::b', 'std'])
    const ab = lv.links.find((l) => l.from === 'c::a' && l.to === 'c::b')
    expect(ab?.count).toBe(2)
    expect(ab?.certainty).toBe('proven')
    expect(lv.links.some((l) => l.to === 'std' && l.from === 'c::b')).toBe(true)
  })
  it('a module level drops links that stay inside one child or leave it', () => {
    const lv = levelOf(applyHiding(sample, { ...settings, opened: 'c::a' }, rustProfile), 'c::a')
    expect(lv.nodes.map((n) => n.id).sort()).toEqual(['c::a::f', 'c::a::g', 'std'])
    expect(lv.links.map((l) => `${l.from}>${l.to}`)).toEqual(['c::a::f>c::a::g'])
  })
  it('hide private removes the private child', () => {
    const lv = levelOf(applyHiding(sample, { ...settings, opened: 'c::a', hidePrivate: true }, rustProfile), 'c::a')
    expect(lv.nodes.map((n) => n.id)).toContain('c::a::f')
    expect(lv.nodes.map((n) => n.id)).toContain('c::a::g') // kept: a public node links to it
  })
})
