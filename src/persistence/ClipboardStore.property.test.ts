// Feature: feature-batch-1, Property 4: Clipboard round trip
// **Validates: Requirements 8.2, 8.3**
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { Fragment } from '../domain/WorkspaceSnapshot'
import { CLIPBOARD_KEY, ClipboardStore, type Copied } from './ClipboardStore'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  }
}

// Integers avoid -0 and non-finite doubles, which JSON cannot round-trip.
const key = fc.stringMatching(/^[a-z]{1,8}$/)
const item = fc.dictionary(key, fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null)), { maxKeys: 4 })
const position = fc.record({ x: fc.integer(), y: fc.integer() })
const id = fc.uuid()

const copiedArb: fc.Arbitrary<Copied> = fc.record({
  fragment: fc.record({
    placements: fc.array(item, { maxLength: 4 }),
    shapes: fc.array(item, { maxLength: 4 }),
    links: fc.array(item, { maxLength: 4 }),
  }) as unknown as fc.Arbitrary<Fragment>,
  portNodes: fc.array(fc.record({ id, portId: id, position }), { maxLength: 4 }),
  fromDiagramId: id,
  sizes: fc
    .array(fc.tuple(id, fc.record({ width: fc.integer({ min: 1 }), height: fc.integer({ min: 1 }) })), { maxLength: 4 })
    .map((entries) => new Map(entries)),
})

const anyJson = fc.oneof(fc.string(), fc.jsonValue().map((v) => JSON.stringify(v)), fc.object().map((v) => JSON.stringify(v)))

describe('ClipboardStore properties', () => {
  it('load(save(c)) equals c', () => {
    fc.assert(
      fc.property(copiedArb, (copied) => {
        const store = new ClipboardStore(memoryStorage())
        expect(store.save(copied)).toBe(true)
        expect(store.load()).toEqual(copied)
      }),
      { numRuns: 100 },
    )
  })

  it('any stored string loads as null or a valid Copied without throwing', () => {
    fc.assert(
      fc.property(anyJson, (text) => {
        const storage = memoryStorage()
        storage.setItem(CLIPBOARD_KEY, text)
        const store = new ClipboardStore(storage)
        const loaded = store.load()
        if (loaded === null) return
        expect(typeof loaded.fromDiagramId).toBe('string')
        expect(Array.isArray(loaded.fragment.placements)).toBe(true)
        expect(Array.isArray(loaded.fragment.shapes)).toBe(true)
        expect(Array.isArray(loaded.fragment.links)).toBe(true)
        expect(Array.isArray(loaded.portNodes)).toBe(true)
        expect(loaded.sizes).toBeInstanceOf(Map)
      }),
      { numRuns: 200 },
    )
  })
})
