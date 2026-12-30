import { describe, expect, it } from 'vitest'
import { compileSource } from '../language/compileSource'
import { tabGroups } from './tabGroups'
describe('tabGroups', () => {
  const text = `user U
diagram Main { use U }
diagram "One" e2e file "e2e/a.spec.ts" { use U }
diagram "Two" e2e file "e2e/b.spec.ts" { use U }
diagram "Three" e2e file "e2e/a.spec.ts" { use U }
diagram Other { use U }`
  it('keeps ordinary diagrams in the strip and groups e2e diagrams by spec file in text order', () => {
    const groups = tabGroups(compileSource(text).workspace!.diagrams)
    expect(groups.main.map((d) => d.name)).toEqual(['Main', 'Other'])
    expect(groups.e2e.map((g) => [g.file, g.diagrams.map((d) => d.name)])).toEqual([['e2e/a.spec.ts', ['One', 'Three']], ['e2e/b.spec.ts', ['Two']]])
  })
  it('has no groups when there is no e2e diagram', () => {
    expect(tabGroups(compileSource('user U\ndiagram Main { use U }').workspace!.diagrams).e2e).toEqual([])
  })
})
