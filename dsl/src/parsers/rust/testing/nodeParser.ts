/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRustParser } from '../loadRustParser'

const require = createRequire(import.meta.url)

/** In node the two wasm files are plain file paths. */
export const nodeParser = createRustParser(require.resolve('web-tree-sitter/web-tree-sitter.wasm'), require.resolve('tree-sitter-rust/tree-sitter-rust.wasm'))

export const FIXTURES = new URL('../../../../fixtures/rust/', import.meta.url)

/** Every file of a fixture crate except the golden file, keyed by path relative to the crate folder. */
export function readCrate(crate: string): Map<string, string> {
  const root = new URL(`${crate}/`, FIXTURES)
  const files = new Map<string, string>()
  const walk = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry)
      if (statSync(full).isDirectory()) walk(full, `${prefix}${entry}/`)
      else if (entry !== 'expected.facts.json') files.set(`${prefix}${entry}`, readFileSync(full, 'utf8'))
    }
  }
  walk(fileURLToPath(root), '')
  return files
}
