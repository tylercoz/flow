import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { createRustParser, parseRust } from './rustParser'

const require = createRequire(import.meta.url)
const read = (p: string) => readFileSync(new URL(`../../../fixtures/rust/${p}`, import.meta.url), 'utf8')
const parserPromise = createRustParser(require.resolve('web-tree-sitter/web-tree-sitter.wasm'), require.resolve('tree-sitter-rust/tree-sitter-rust.wasm'))

describe('tree-sitter Rust spike (node)', () => {
  it('parses the basic fixture without errors', async () => {
    const r = parseRust(await parserPromise, read('basic/src/lib.rs'))
    expect(r.hasError).toBe(false)
    expect(r.items.length).toBeGreaterThan(3)
  })

  it('keeps a partial tree and ERROR nodes for a broken file', async () => {
    const r = parseRust(await parserPromise, read('edge/src/broken.rs'))
    expect(r.hasError).toBe(true)
    expect(r.items).toContain('function_item')
    expect(r.errors.length).toBeGreaterThan(0)
  })

  it('parses a 5000-line synthetic file', async () => {
    const src = Array.from({ length: 1000 }, (_, i) => `pub struct S${i} { a: u32 }\nimpl S${i} {\n    pub fn f(&self) -> u32 {\n        self.a + ${i}\n    }\n}\n`).join('')
    const r = parseRust(await parserPromise, src)
    expect(r.hasError).toBe(false)
    expect(r.items.length).toBe(2000)
  })
})
