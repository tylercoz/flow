import type { Resource } from '../domain/Resource'
import type { UnitTest } from '../domain/TestBlock'
// How many titles a file shows before "Show more", so a component with hundreds of tests stays readable.
export const TEST_CAP = 10
export type TestFileGroup = { file: string; tests: UnitTest[] }
export type TestGroups = { total: number; files: TestFileGroup[] }
// The unit tests of a resource grouped by test file, or null when it has none, so the panel shows no section at all.
export function testGroups(resource: Resource): TestGroups | null {
  const files = resource.tests.filter((b) => b.tests.length > 0).map((b) => ({ file: b.file, tests: b.tests }))
  return files.length === 0 ? null : { total: files.reduce((n, f) => n + f.tests.length, 0), files }
}
// The titles to list now, and how many stay hidden behind "Show more".
export function visibleTests(tests: readonly UnitTest[], expanded: boolean): { shown: readonly UnitTest[]; hidden: number } {
  const shown = expanded ? tests : tests.slice(0, TEST_CAP)
  return { shown, hidden: tests.length - shown.length }
}
