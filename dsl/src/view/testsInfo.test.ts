import { describe, expect, it } from 'vitest'
import { compileSource } from '../language/compileSource'
import { resourceInfo } from './resourceInfo'
import { TEST_CAP, testGroups, visibleTests } from './testsInfo'
const titles = (n: number) => Array.from({ length: n }, (_, i) => `"t${i}"`).join(', ')
function resources(text: string) {
  const { workspace } = compileSource(text)
  return { workspace: workspace!, byName: (name: string) => workspace!.resources.all.find((r) => r.name === name)! }
}
describe('testGroups', () => {
  it('is null for a resource with no tests, and the info then has no tests entry', () => {
    const { workspace, byName } = resources('user U')
    expect(testGroups(byName('U'))).toBeNull()
    expect(resourceInfo(byName('U'), workspace)).not.toHaveProperty('tests')
  })
  it('counts every test and keeps one group per file', () => {
    const { workspace, byName } = resources(`user U tests "a.ts" { "x", "y" note "n" } tests "b.ts" { "z" }`)
    const groups = testGroups(byName('U'))!
    expect(groups.total).toBe(3)
    expect(groups.files.map((f) => [f.file, f.tests.map((t) => t.title)])).toEqual([['a.ts', ['x', 'y']], ['b.ts', ['z']]])
    expect(resourceInfo(byName('U'), workspace).tests).toEqual(groups)
  })
  it('skips a block with no titles', () => {
    expect(testGroups(resources('user U tests "a.ts" { }').byName('U'))).toBeNull()
  })
})
describe('visibleTests', () => {
  const many = resources(`user U tests "a.ts" { ${titles(TEST_CAP + 5)} }`).byName('U').tests[0].tests
  it('caps the list and says how many are hidden', () => {
    expect(visibleTests(many, false)).toEqual({ shown: many.slice(0, TEST_CAP), hidden: 5 })
  })
  it('shows all once expanded', () => {
    expect(visibleTests(many, true)).toEqual({ shown: many, hidden: 0 })
  })
  it('shows a short list as it is', () => {
    expect(visibleTests(many.slice(0, 3), false).hidden).toBe(0)
  })
})
