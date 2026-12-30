import runtimeWasm from 'web-tree-sitter/web-tree-sitter.wasm?url'
import grammarWasm from 'tree-sitter-rust/tree-sitter-rust.wasm?url'
import { createRustParser, parseRust } from './rustParser'

// Classic (iife) worker, as the ELK worker is: source in, summary out.
const parser = createRustParser(runtimeWasm, grammarWasm)
self.onmessage = async (e: MessageEvent<string>) => {
  try {
    self.postMessage({ ok: true, ...parseRust(await parser, e.data), runtimeWasm, grammarWasm })
  } catch (err) {
    self.postMessage({ ok: false, error: String(err) })
  }
}
