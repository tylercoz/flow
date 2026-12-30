import { Parser, Language } from 'web-tree-sitter'

/** Loads the runtime and the Rust grammar from two URLs (file paths in node, asset URLs in a browser). */
export async function createRustParser(runtimeWasm: string, grammarWasm: string): Promise<Parser> {
  // locateFile is the documented way to point the runtime at its own .wasm.
  await Parser.init({ locateFile: () => runtimeWasm })
  const parser = new Parser()
  parser.setLanguage(await Language.load(grammarWasm))
  return parser
}
