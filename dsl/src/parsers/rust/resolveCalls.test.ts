import { describe, expect, it } from 'vitest'
import { COMMON_METHODS, typePathOf } from './resolveReceiver'
import { parseCrate } from './parseCrate'
import { nodeParser, readCrate } from './testing/nodeParser'

// fixtures/rust/links2: who `x.m()` calls when the receiver type is (or is not) known from the function body.
const files = readCrate('links2')
const list = parseCrate(files, await nodeParser)
const callsFrom = (from: string) => list.links.filter((l) => l.kind === 'calls' && l.from === `links2::${from}`).map((l) => `${l.to.replace('links2::', '')} ${l.certainty}`).sort()
const src = (files.get('src/lib.rs') ?? '').split('\n')

describe('method calls with a known receiver', () => {
  it('links only the receiver type, proven, and nothing for std types or common names', () => {
    expect(callsFrom('<Engine>::run')).toEqual([
      '<Core>::len proven',
      '<Core>::new proven',
      '<Core>::spin proven', // `self.core.spin()`, `c.spin()`, and `x.spin()` inside the closure
      '<Other>::lonely approximate', // w is unknown: one candidate, not a common name (unknown: &impl Sized reaches trait methods only)
      '<Other>::spin proven',
      '<Part>::fit proven',
      '<Part>::len proven',
    ])
  })

  it('does not link `.len()` on a std type or an unknown receiver to a crate method', () => {
    const lens = list.links.filter((l) => l.kind === 'calls' && l.from === 'links2::<Engine>::run' && l.to.endsWith('::len'))
    expect(lens.every((l) => l.certainty === 'proven')).toBe(true)
  })

  it('proves a call inside a closure when its receiver type is known', () => {
    const l = list.links.find((x) => x.from === 'links2::<Engine>::run' && x.to === 'links2::<Core>::spin')
    expect(l?.certainty).toBe('proven')
  })

  it('uses the line of the method name, not the start of the chain', () => {
    const l = list.links.find((x) => x.from === 'links2::<Engine>::chain' && x.to === 'links2::<Part>::len')
    expect(l?.certainty).toBe('proven')
    expect(src[(l?.line ?? 1) - 1].trim()).toBe('.len();')
  })

  it('does not link `self.core.len()` in another method to Part::len', () => {
    expect(callsFrom('<Engine>::show')).toEqual(['<Core>::len proven'])
  })

  it('trusts a trait constructor the crate does not define, such as Default::default', () => {
    expect(callsFrom('<Engine>::make')).toEqual(['<Core>::spin proven'])
  })

  it('links a type parameter or dyn Trait receiver to trait methods only', () => {
    expect(callsFrom('<Engine>::generic')).toEqual(['<Core as Turn>::turn approximate'])
  })
})

describe('receiver helpers', () => {
  it('reads the type path of a written type', () => {
    expect(typePathOf("&'a mut Box<Foo<T>>")).toEqual(['Foo'])
    expect(typePathOf('a::B')).toEqual(['a', 'B'])
    expect(typePathOf('[u8]')).toEqual(['[]'])
    expect(typePathOf('impl Fn()')).toBeNull()
  })

  it('lists std method names that need a known receiver', () => {
    for (const n of ['fmt', 'len', 'clone', 'next', 'iter', 'unwrap', 'fetch_add', 'into_inner', 'local_addr', 'remaining', 'as_raw_fd']) expect(COMMON_METHODS.has(n)).toBe(true)
    expect(COMMON_METHODS.has('lonely')).toBe(false)
  })
})
