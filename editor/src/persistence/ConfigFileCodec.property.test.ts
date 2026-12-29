// Feature: feature-batch-1, Property 25: Config file round trip
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { format, parse, type FormatEntry } from './ConfigFileCodec'

const keyArb = fc.stringMatching(/^[A-Za-z_][A-Za-z0-9_.-]{0,8}$/)
// Any text is supported; bias towards characters that force quoting or escaping.
const valueArb = fc.oneof(
  fc.string({ unit: 'binary', maxLength: 20 }),
  fc.array(fc.constantFrom('a', ' ', '#', '"', "'", '\\', '\n', '\r', '\t', '=', ':', ';', '[', ']'), { maxLength: 12 }).map((c) => c.join('')),
)
// Section names are trimmed when read, and cannot hold ']' or line breaks.
const sectionArb = fc
  .string({ minLength: 1, maxLength: 10 })
  .filter((s) => !/[\]\r\n]/.test(s) && s.trim() === s && s !== '')

const entriesArb = (withSections: boolean) =>
  fc
    .uniqueArray(
      fc.record({
        key: keyArb,
        default: valueArb,
        section: withSections ? fc.option(sectionArb, { nil: undefined }) : fc.constant(undefined),
      }),
      // Keys are unique per section in ini and unique overall in env.
      { selector: (e) => `${e.section ?? '\u0000'}\u0001${e.key}`, maxLength: 12 },
    )
    .map((list) => list.map((e): FormatEntry => (e.section === undefined ? { key: e.key, default: e.default } : e)))

/** ini output groups entries by section in first-appearance order, the unsectioned group first. */
function groupBySection(entries: FormatEntry[]): FormatEntry[] {
  const groups = new Map<string | undefined, FormatEntry[]>([[undefined, []]])
  for (const e of entries) groups.set(e.section, [...(groups.get(e.section) ?? []), e])
  return [...groups.values()].flat()
}

describe('Property 25: config file round trip', () => {
  it('env: keys and defaults survive and nothing is skipped', () => {
    // **Validates: Requirements 42.1, 42.2, 42.4**
    fc.assert(
      fc.property(
        entriesArb(false).filter((es) => new Set(es.map((e) => e.key)).size === es.length),
        (entries) => {
          const result = parse(format(entries, 'env'), 'env')
          expect(result.skipped).toBe(0)
          expect(result.entries).toEqual(entries.map((e) => ({ key: e.key, default: e.default })))
        },
      ),
      { numRuns: 100 },
    )
  })

  it('ini: keys, defaults and sections survive and nothing is skipped', () => {
    // **Validates: Requirements 42.1, 42.2, 42.4**
    fc.assert(
      fc.property(entriesArb(true), (entries) => {
        const result = parse(format(entries, 'ini'), 'ini')
        expect(result.skipped).toBe(0)
        expect(result.entries).toEqual(
          groupBySection(entries).map((e) => (e.section === undefined ? { key: e.key, default: e.default } : e)),
        )
      }),
      { numRuns: 100 },
    )
  })
})
