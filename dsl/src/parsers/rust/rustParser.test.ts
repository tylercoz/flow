import { describe, expect, it } from 'vitest'
import { nodeParser, readCrate } from './testing/nodeParser'

// The grammar loads offline in node and keeps a partial tree for a broken file (docs/parser-spike.md).
describe('tree-sitter Rust loader (node)', () => {
  it('parses the basic fixture without errors', async () => {
    const tree = (await nodeParser).parse(readCrate('basic').get('src/lib.rs') ?? '')
    expect(tree?.rootNode.hasError).toBe(false)
    expect(tree?.rootNode.namedChildren.length).toBeGreaterThan(3)
    tree?.delete()
  })

  it('keeps a partial tree and ERROR nodes for a broken file', async () => {
    const tree = (await nodeParser).parse(readCrate('edge').get('src/broken.rs') ?? '')
    expect(tree?.rootNode.hasError).toBe(true)
    expect(tree?.rootNode.namedChildren.map((c) => c.type)).toContain('function_item')
    tree?.delete()
  })

  it('parses a 5000-line synthetic file', async () => {
    const src = Array.from({ length: 1000 }, (_, i) => `pub struct S${i} { a: u32 }\nimpl S${i} {\n    pub fn f(&self) -> u32 {\n        self.a + ${i}\n    }\n}\n`).join('')
    const tree = (await nodeParser).parse(src)
    expect(tree?.rootNode.hasError).toBe(false)
    expect(tree?.rootNode.namedChildren.length).toBe(2000)
    tree?.delete()
  })
})
