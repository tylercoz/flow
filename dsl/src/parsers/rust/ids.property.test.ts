import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseCrate } from './parseCrate'
import { nodeParser, readCrate } from './testing/nodeParser'

const CRATES = ['basic', 'links', 'tests', 'edge']

// Blank lines between lines never change what an item is, so ids must not move (code-model.md section 2).
describe('ids are stable under blank lines', () => {
  it('adding blank lines to a file changes no id', async () => {
    const parser = await nodeParser
    const base = new Map(CRATES.map((c) => [c, readCrate(c)]))
    const baseIds = new Map(CRATES.map((c) => [c, parseCrate(base.get(c) ?? new Map(), parser).nodes.map((n) => n.id)]))
    fc.assert(
      fc.property(fc.constantFrom(...CRATES), fc.nat(), fc.array(fc.nat(), { minLength: 1, maxLength: 6 }), (crate, fileSeed, cuts) => {
        const files = new Map(base.get(crate))
        const rs = [...files.keys()].filter((p) => p.endsWith('.rs'))
        const path = rs[fileSeed % rs.length]
        const lines = (files.get(path) ?? '').split('\n')
        for (const cut of cuts) lines.splice(cut % (lines.length + 1), 0, '')
        files.set(path, lines.join('\n'))
        expect(parseCrate(files, parser).nodes.map((n) => n.id)).toEqual(baseIds.get(crate))
      }),
      { numRuns: 60 },
    )
  })
})
