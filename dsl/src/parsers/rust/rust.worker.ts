import runtimeWasm from 'web-tree-sitter/web-tree-sitter.wasm?url'
import grammarWasm from 'tree-sitter-rust/tree-sitter-rust.wasm?url'
import { createRustParser } from './loadRustParser'
import { parseCrate } from './parseCrate'

// Classic (iife) worker, as the ELK worker is: files in, fact list (or error text) out.
const parser = createRustParser(runtimeWasm, grammarWasm)
self.onmessage = async (e: MessageEvent<Record<string, string>>) => {
  try {
    self.postMessage({ ok: true, facts: parseCrate(new Map(Object.entries(e.data)), await parser) })
  } catch (err) {
    self.postMessage({ ok: false, error: String(err) })
  }
}
