import { describe, expect, it } from 'vitest'
import { CLIPBOARD_KEY, ClipboardStore, type Copied } from './ClipboardStore'

function fakeStorage(failSet = false) {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (failSet) throw new Error('quota')
      data.set(k, v)
    },
    removeItem: (k: string) => void data.delete(k),
  }
}

const copied: Copied = {
  fragment: { placements: [], shapes: [], links: [] },
  portNodes: [{ id: 'n1', portId: 'p1', position: { x: 1, y: 2 } }],
  fromDiagramId: 'd1',
  sizes: new Map([['a', { width: 10, height: 20 }]]),
}

describe('ClipboardStore', () => {
  it('round-trips a copy including sizes', () => {
    const store = new ClipboardStore(fakeStorage())
    expect(store.save(copied)).toBe(true)
    expect(store.load()).toEqual(copied)
    expect(store.lastLoadWasCorrupt).toBe(false)
  })

  it('returns null without flagging corruption when nothing is stored', () => {
    const store = new ClipboardStore(fakeStorage())
    expect(store.load()).toBeNull()
    expect(store.lastLoadWasCorrupt).toBe(false)
  })

  it.each([
    ['invalid JSON', '{nope'],
    ['wrong shape', JSON.stringify({ fragment: 1 })],
    ['bad size entry', JSON.stringify({ ...copied, sizes: [['a', 5]] })],
  ])('discards %s and flags it', (_name, text) => {
    const storage = fakeStorage()
    storage.data.set(CLIPBOARD_KEY, text)
    const store = new ClipboardStore(storage)
    expect(store.load()).toBeNull()
    expect(store.lastLoadWasCorrupt).toBe(true)
    expect(storage.data.has(CLIPBOARD_KEY)).toBe(false)
  })

  it('returns false instead of throwing when storage refuses the write', () => {
    expect(new ClipboardStore(fakeStorage(true)).save(copied)).toBe(false)
  })

  it('returns null instead of throwing when storage cannot be read', () => {
    const store = new ClipboardStore({
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {},
      removeItem: () => {},
    })
    expect(store.load()).toBeNull()
  })
})
