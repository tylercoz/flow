import { describe, expect, it } from 'vitest'
import type { FactList } from '../facts/types'
import { missingCargo, workspaceNotice } from './workspaceNotice'

const list = (messages: string[], nodes = 1): FactList => ({
  language: 'rust', root: 'c', nodes: Array.from({ length: nodes }, (_, i) => ({ id: `c${i}`, kind: 'crate', name: 'c', parent: null, file: '', lines: [1, 1], visibility: 'pub', attrs: [], isTest: false, doc: null, data: {} })), links: [],
  problems: messages.map((message) => ({ file: '', line: null, message })),
} as FactList)

describe('workspaceNotice', () => {
  it('is null for a crate that read fine', () => {
    expect(workspaceNotice(list([], 4), '[package]\nname = "a"')).toBeNull()
  })
  it('names the members from Cargo.toml', () => {
    const n = workspaceNotice(list(['no src/lib.rs or src/main.rs']), '[workspace]\nmembers = [\n "crates/a",\n "crates/b",\n]')
    expect(n?.title).toContain('Cargo workspace')
    expect(n?.members).toEqual(['crates/a', 'crates/b'])
    expect(n?.advice).toBe('Pick one member folder.')
  })
  it('reads members out of the problem text when there is no Cargo.toml text', () => {
    const n = workspaceNotice(list(['Cargo workspace; members: serde, serde_derive, serde_test.']))
    expect(n?.members).toEqual(['serde', 'serde_derive', 'serde_test'])
  })
  it('explains a folder with no crate root', () => {
    const n = workspaceNotice(list(['no src/lib.rs or src/main.rs']), '[package]\nname = "x"')
    expect(n?.title).toContain('No crate root')
    expect(n?.members).toEqual([])
  })
})

describe('workspaceNotice for a folder of crates', () => {
  it('names the crates the reader found when the folder has no Cargo.toml', () => {
    const l = { ...list([]), problems: [{ file: '', line: null, message: 'not a crate: contains 2 crates. Open one: cli, core', members: ['cli', 'core'] }] } as FactList
    expect(workspaceNotice(l)).toEqual({ title: 'This folder holds 2 crates: pick one', members: ['cli', 'core'], advice: 'Open one of these folders.' })
  })
})

describe('missingCargo', () => {
  it('reports either wording of the reader problem, and nothing for a crate that read fine', () => {
    expect(missingCargo(list(['Cargo.toml not found']))).toMatch(/No Cargo\.toml/)
    expect(missingCargo(list(['no Cargo.toml found in this folder']))).toMatch(/No Cargo\.toml/)
    expect(missingCargo(list(['skipped a macro']))).toBeNull()
  })
})
