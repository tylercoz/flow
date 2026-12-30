import { describe, expect, it } from 'vitest'
import { parseCrate } from './parseCrate'
import { nodeParser, readCrate } from './testing/nodeParser'

// fixtures/rust/links3: calls on generic, dyn and impl Trait receivers, overloads and typed values.
const list = parseCrate(readCrate('links3'), await nodeParser)
const callsFrom = (from: string) => list.links.filter((l) => l.kind === 'calls' && l.from === `links3::${from}`).map((l) => `${l.to.replace('links3::', '')} ${l.certainty}`).sort()

describe('calls on a type parameter, dyn Trait or impl Trait', () => {
  it('link the trait, never one impl', () => {
    expect(callsFrom('generic')).toEqual(['Source approximate'])
    expect(callsFrom('dynamic')).toEqual(['Source approximate'])
    expect(callsFrom('opaque')).toEqual(['Source approximate'])
  })

  it('link the trait for a field whose type is a type parameter of its struct', () => {
    expect(callsFrom('<Holder<S>>::run')).toEqual(['Lift approximate'])
  })

  it('link nothing when no crate trait declares the method', () => {
    expect(callsFrom('outside')).toEqual([])
  })

  it('link the trait for `Trait::method(x)`', () => {
    expect(callsFrom('trait_static')).toEqual(['Source approximate'])
  })

  it('link the trait when an unknown receiver names a method only trait impls define', () => {
    expect(callsFrom('unknown')).toEqual(['Source approximate'])
  })
})

describe('a method one crate trait declares and one impl defines', () => {
  it('links the trait when the receiver is unknown', () => {
    expect(callsFrom('lone')).toEqual(['Lone approximate'])
  })
})

describe('an unknown receiver and a method name', () => {
  it('links two candidate types, approximate, and none for three or more', () => {
    expect(callsFrom('guess')).toEqual(['<C1>#2::pair approximate', '<C2>#2::pair approximate'])
  })
})

describe('calls that more than one impl could answer', () => {
  it('are never proven (Wrap::from has two From impls)', () => {
    expect(list.links.filter((l) => l.kind === 'calls' && l.certainty === 'proven' && l.to.includes('as From'))).toEqual([])
    expect(callsFrom('overloaded')).toEqual([])
  })
})

describe('calls on a value whose type the body says', () => {
  it('prove a struct literal field, a constructor result, a typed parameter', () => {
    expect(callsFrom('known')).toEqual(['<A as Source>::pull proven', '<Solo>::go proven', '<Solo>::make proven'])
    expect(callsFrom('typed')).toEqual(['<B as Source>::weigh proven'])
  })

  it('prove a let mut binding and an awaited constructor', () => {
    expect(callsFrom('later')).toEqual(['<Solo>::halt proven', '<Solo>::make proven', '<Solo>::open proven', '<Solo>::stop proven'])
  })

  it('prove the value inside .unwrap() after a method chain', () => {
    expect(callsFrom('chained')).toEqual(['<Solo>::fallible proven', '<Solo>::make proven', '<Solo>::tick proven'])
  })

  it('prove a value wrapped by Arc::new, Rc::new or Box::new', () => {
    expect(callsFrom('wrapped')).toEqual(['<Solo>::make proven', '<Solo>::tock proven'])
  })

  it('prove the same inside a test', () => {
    expect(callsFrom('tests::in_a_test')).toEqual(['<A as Source>::weigh proven', '<Solo>::go proven', '<Solo>::make proven'])
  })
})
