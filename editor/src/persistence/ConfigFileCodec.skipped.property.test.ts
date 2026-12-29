// Feature: feature-batch-1, Property 26: Skipped lines
// **Validates: Requirements 42.3**
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parse, type ParsedEntry } from './ConfigFileCodec'

type Line =
  | { kind: 'valid'; text: string; entry: { key: string; default: string } }
  | { kind: 'section'; text: string; name: string }
  | { kind: 'invalid'; text: string }
  | { kind: 'ignorable'; text: string }

const key = fc.stringMatching(/^[A-Za-z_][A-Za-z0-9_]{0,8}$/)
const value = fc.stringMatching(/^[A-Za-z0-9_/]{0,10}$/)
const name = fc.stringMatching(/^[A-Za-z0-9_]{1,8}$/)

const validLine = (sep: string): fc.Arbitrary<Line> =>
  fc.tuple(key, value).map(([k, v]) => ({ kind: 'valid', text: `${k}${sep}${v}`, entry: { key: k, default: v } }))

const invalid = (extra: string[]): fc.Arbitrary<Line> =>
  fc.oneof(fc.constantFrom('no separator here', '=novalue', '1BAD=x', ...extra), fc.constant('9')).map((text) => ({ kind: 'invalid', text }))

const ignorable = (comments: string[]): fc.Arbitrary<Line> =>
  fc.oneof(fc.constantFrom('', '   '), name.chain((n) => fc.constantFrom(...comments).map((c) => `${c} ${n}`))).map((text) => ({
    kind: 'ignorable',
    text,
  }))

const envLines = fc.array(fc.oneof(validLine('='), invalid([]), ignorable(['#'])), { maxLength: 30 })
const iniLines = fc.array(
  fc.oneof(
    validLine(' = '),
    validLine(':'),
    name.map((n): Line => ({ kind: 'section', text: `[${n}]`, name: n })),
    invalid(['[unterminated', '[]', '[  ]']),
    ignorable(['#', ';']),
  ),
  { maxLength: 30 },
)

function expected(lines: Line[], withSections: boolean) {
  const entries: ParsedEntry[] = []
  let section: string | undefined
  for (const l of lines) {
    if (l.kind === 'section') section = l.name
    else if (l.kind === 'valid') entries.push(withSections && section !== undefined ? { ...l.entry, section } : { ...l.entry })
  }
  return { entries, skipped: lines.filter((l) => l.kind === 'invalid').length }
}

describe('Property 26: Skipped lines', () => {
  for (const [format, arb] of [['env', envLines], ['ini', iniLines]] as const) {
    it(`${format}: parse returns every valid entry in order and counts exactly the invalid lines`, () => {
      fc.assert(
        fc.property(arb, fc.constantFrom('\n', '\r\n'), (lines, eol) => {
          const result = parse(lines.map((l) => l.text).join(eol), format)
          expect(result).toEqual(expected(lines, format === 'ini'))
        }),
        { numRuns: 100 },
      )
    })
  }
})
