import { describe, expect, it } from 'vitest'
import { fromInput, normalisePath, readCrateFiles, stripCommonRoot, type PickedFile } from './crateFiles'
import { MemorySourceStore } from './sourceStore'

const f = (path: string, text = path): PickedFile => ({ path, read: async () => text })

describe('normalisePath', () => {
  it('uses forward slashes and drops a leading ./', () => {
    expect(normalisePath('.\\src\\lib.rs')).toBe('src/lib.rs')
    expect(normalisePath('/src/a.rs')).toBe('src/a.rs')
  })
})

describe('stripCommonRoot', () => {
  it('drops the shared first folder', () => expect(stripCommonRoot(['c/Cargo.toml', 'c/src/lib.rs'])).toEqual(['Cargo.toml', 'src/lib.rs']))
  it('keeps paths that do not share one', () => expect(stripCommonRoot(['Cargo.toml', 'src/lib.rs'])).toEqual(['Cargo.toml', 'src/lib.rs']))
})

describe('readCrateFiles', () => {
  // A nested Cargo.toml is kept: the reader uses it to name member crates and other packages' folders.
  it('keeps Cargo.toml files and .rs files only, skips build folders, and sorts', async () => {
    const files = await readCrateFiles([f('c\\src\\b.rs'), f('c/target/debug/x.rs'), f('c/README.md'), f('c/Cargo.toml', 'toml'), f('c/src/a.rs'), f('c/sub/Cargo.toml')], true)
    expect(Object.keys(files).sort()).toEqual(['Cargo.toml', 'src/a.rs', 'src/b.rs', 'sub/Cargo.toml'])
    expect(files['Cargo.toml']).toBe('toml')
  })
  it('leaves paths alone when the root is not included', async () => {
    expect(Object.keys(await readCrateFiles([f('src/lib.rs'), f('Cargo.toml')]))).toEqual(['Cargo.toml', 'src/lib.rs'])
  })
})

describe('fromInput', () => {
  it('uses the relative path of each file', async () => {
    const file = Object.assign(new File(['x'], 'lib.rs'), { webkitRelativePath: 'c/src/lib.rs' })
    const [p] = fromInput([file] as unknown as FileList)
    expect(p.path).toBe('c/src/lib.rs')
    expect(await p.read()).toBe('x')
  })
})

describe('MemorySourceStore', () => {
  it('saves, loads a copy and clears', async () => {
    const s = new MemorySourceStore()
    expect(await s.load()).toBeNull()
    await s.save({ a: '1' })
    expect(await s.load()).toEqual({ a: '1' })
    await s.clear()
    expect(await s.load()).toBeNull()
  })
})
