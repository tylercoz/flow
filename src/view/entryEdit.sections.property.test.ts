// Feature: feature-batch-1, Property 6: Section grouping
// **Validates: Requirements 18.2**
import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import { groupBySection } from './entryEdit'

const entryArb = fc.record({
  id: fc.uuid(),
  section: fc.option(fc.constantFrom('', 'A', 'B', 'C'), { nil: undefined }),
})

describe('Property 6: Section grouping', () => {
  it('returns every entry once, in order within a section, unsectioned group first, sections by first appearance', () => {
    fc.assert(
      fc.property(fc.array(entryArb, { maxLength: 30 }), (entries) => {
        const groups = groupBySection(entries)

        const indices = groups.flatMap((g) => g.items.map((i) => i.index)).sort((a, b) => a - b)
        expect(indices).toEqual(entries.map((_, i) => i))

        for (const g of groups) {
          for (const item of g.items) {
            expect(item.entry).toBe(entries[item.index])
            expect(item.entry.section ?? '').toBe(g.section)
          }
          const own = g.items.map((i) => i.index)
          expect(own).toEqual([...own].sort((a, b) => a - b))
        }

        const names = groups.map((g) => g.section)
        expect(new Set(names).size).toBe(names.length)
        if (names.includes('')) expect(names[0]).toBe('')

        const firstSeen = [...new Set(entries.map((e) => e.section ?? '').filter((s) => s !== ''))]
        expect(names.filter((s) => s !== '')).toEqual(firstSeen)
      }),
      { numRuns: 100 },
    )
  })
})
