import { describe, expect, it } from 'vitest'
import { format, parse } from './ConfigFileCodec'

describe('ConfigFileCodec env', () => {
  it('parses plain, exported and quoted values, ignoring comments', () => {
    const text = [
      '# comment',
      '',
      'A=1',
      'export B="two words"',
      "C='it''s'",
      'D=value # trailing',
      'E="x # y"',
      'F=',
    ].join('\n')
    const { entries, skipped } = parse(text, 'env')
    expect(skipped).toBe(0)
    expect(entries.map((e) => [e.key, e.default])).toEqual([
      ['A', '1'],
      ['B', 'two words'],
      ['C', 'it'],
      ['D', 'value'],
      ['E', 'x # y'],
      ['F', ''],
    ])
  })

  it('counts lines without "=" or with a bad key as skipped', () => {
    const { entries, skipped } = parse('A=1\nnonsense\n=x\n1BAD=y\n# c\n', 'env')
    expect(entries).toHaveLength(1)
    expect(skipped).toBe(3)
  })

  it('round-trips values needing quotes', () => {
    const input = [
      { key: 'A', default: 'a b' },
      { key: 'B', default: 'line1\nline2' },
      { key: 'C', default: 'say "hi" # now' },
      { key: 'D', default: '' },
    ]
    const result = parse(format(input, 'env'), 'env')
    expect(result.skipped).toBe(0)
    expect(result.entries).toEqual(input)
  })
})

describe('ConfigFileCodec ini', () => {
  it('groups entries by section and accepts = and :', () => {
    const text = '; c\ntop=1\n[db]\nhost = localhost\nport: 5432\n# c\n[ app ]\nname="x y"\n'
    const { entries, skipped } = parse(text, 'ini')
    expect(skipped).toBe(0)
    expect(entries).toEqual([
      { key: 'top', default: '1' },
      { key: 'host', default: 'localhost', section: 'db' },
      { key: 'port', default: '5432', section: 'db' },
      { key: 'name', default: 'x y', section: 'app' },
    ])
  })

  it('counts malformed lines as skipped', () => {
    const { entries, skipped } = parse('[]\n[open\nnoseparator\n=v\nok=1\n', 'ini')
    expect(entries).toHaveLength(1)
    expect(skipped).toBe(4)
  })

  it('writes sectionless entries first, then sections in first-appearance order', () => {
    const input = [
      { key: 'a', default: '1', section: 'z' },
      { key: 'b', default: '2' },
      { key: 'c', default: '3', section: 'y' },
      { key: 'd', default: '4', section: 'z' },
    ]
    const text = format(input, 'ini')
    expect(text).toBe('b=2\n\n[z]\na=1\nd=4\n\n[y]\nc=3\n')
    const result = parse(text, 'ini')
    expect(result.skipped).toBe(0)
    expect(result.entries.map((e) => e.key)).toEqual(['b', 'a', 'd', 'c'])
  })
})
