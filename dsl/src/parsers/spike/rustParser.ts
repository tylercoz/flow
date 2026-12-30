import { Parser, Language, type Node } from 'web-tree-sitter'

/** Loads the runtime and the Rust grammar from two URLs (file paths in node, asset URLs in a browser). */
export async function createRustParser(runtimeWasm: string, grammarWasm: string): Promise<Parser> {
  // locateFile is the documented way to point the runtime at its own .wasm.
  await Parser.init({ locateFile: () => runtimeWasm })
  const parser = new Parser()
  parser.setLanguage(await Language.load(grammarWasm))
  return parser
}

export interface ParseSummary {
  ms: number
  hasError: boolean
  /** Top-level node kinds, in source order. */
  items: string[]
  /** ERROR and MISSING nodes with their 1-based line. */
  errors: string[]
  sexp: string
}

export function parseRust(parser: Parser, source: string): ParseSummary {
  const t0 = performance.now()
  const tree = parser.parse(source)
  const ms = performance.now() - t0
  if (!tree) throw new Error('parse returned no tree')
  const root = tree.rootNode
  const errors: string[] = []
  const walk = (n: Node) => {
    if (n.type === 'ERROR' || n.isMissing) errors.push(`${n.isMissing ? 'MISSING' : 'ERROR'} ${n.type} @${n.startPosition.row + 1}`)
    n.children.forEach((c) => c && walk(c))
  }
  walk(root)
  const summary = { ms, hasError: root.hasError, items: root.namedChildren.map((c) => c!.type), errors, sexp: root.toString() }
  tree.delete() // wasm memory is not garbage collected
  return summary
}
