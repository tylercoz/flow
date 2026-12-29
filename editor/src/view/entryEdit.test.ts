import { describe, expect, it } from 'vitest'
import type { NewConfigEntry } from '../domain/ConfigEntry'
import { groupBySection, matchEnvVariable, nextAfterEnter } from './entryEdit'

describe('matchEnvVariable', () => {
  const vars = [{ id: 'v1', name: 'PORT' }]
  it('sets the id on an exact trimmed match and not on a case difference', () => {
    const input: NewConfigEntry[] = [{ key: ' PORT ', typeIds: [], note: '' }, { key: 'port', typeIds: [], note: '' }]
    const r = matchEnvVariable(input, vars)
    expect(r[0].definesEnvVariableId).toBe('v1')
    expect(r[1].definesEnvVariableId).toBeUndefined()
  })
  it('clears an id when the variable no longer matches', () => {
    const r = matchEnvVariable([{ key: 'HOST', typeIds: [], note: '', definesEnvVariableId: 'v1' }], vars)
    expect('definesEnvVariableId' in r[0]).toBe(false)
  })
})
const e = (key: string, section?: string) => ({ key, typeIds: [], note: '', ...(section ? { section } : {}) })
describe('nextAfterEnter', () => {
  it('inserts an empty entry after the index and focuses it', () => {
    const r = nextAfterEnter([e('a'), e('b')], 0)
    expect(r.entries.map((x) => x.key)).toEqual(['a', '', 'b'])
    expect(r.focusIndex).toBe(1)
  })
  it('leaves a last empty row alone', () => {
    const r = nextAfterEnter([e('a'), e('')], 1)
    expect(r.entries).toHaveLength(2)
    expect(r.focusIndex).toBe(1)
  })
  it('appends after a last non-empty row', () => {
    expect(nextAfterEnter([e('a')], 0).entries).toHaveLength(2)
  })
})
describe('groupBySection', () => {
  it('puts unsectioned first, then sections by first appearance, keeping original indexes', () => {
    const g = groupBySection([e('a', 'x'), e('b'), e('c', 'y'), e('d', 'x')])
    expect(g.map((x) => x.section)).toEqual(['', 'x', 'y'])
    expect(g[1].items.map((i) => i.index)).toEqual([0, 3])
    expect(g[0].items.map((i) => i.index)).toEqual([1])
  })
  it('returns no groups for no entries', () => {
    expect(groupBySection([])).toEqual([])
  })
})
