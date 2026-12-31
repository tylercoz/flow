// The sidecar file `<crate>.flowfacts.json`: calls a compiler (rust-analyzer SCIP) resolved, in OUR node ids.
// Written by `npm run facts:rust`, read by the browser. Strings are stored once in `ids` and `files`; a call
// is [caller id index, target id index, file index, line].

export interface Sidecar {
  readonly format: 1
  readonly tool: { readonly rustAnalyzer: string; readonly rustc: string }
  readonly crate: { readonly name: string; readonly version: string | null }
  readonly ids: readonly string[]
  readonly files: readonly string[]
  /** Resolved calls to a node of the crate: [caller, target, file, line]. */
  readonly calls: readonly (readonly [number, number, number, number])[]
  /** [file, line] of function references the compiler resolved to something that is not a node (trait method, outside the crate). */
  readonly opaque: readonly (readonly [number, number])[]
}

const isInt = (v: unknown, max: number): boolean => Number.isInteger(v) && (v as number) >= 0 && (v as number) < max
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string')

/** Parses sidecar text. Returns the sidecar or the reason it cannot be used. */
export function parseSidecar(text: string): Sidecar | string {
  let v: Record<string, unknown>
  try { v = JSON.parse(text) as Record<string, unknown> } catch { return 'Not a JSON file' }
  if (!v || typeof v !== 'object') return 'Not a compiler facts file'
  if (v.format !== 1) return `Unsupported compiler facts format ${String(v.format)} (this app reads format 1)`
  const crate = v.crate as Record<string, unknown> | undefined
  if (!crate || typeof crate.name !== 'string') return 'Compiler facts file has no crate name'
  if (!isStrings(v.ids) || !isStrings(v.files) || !Array.isArray(v.calls) || !Array.isArray(v.opaque)) return 'Compiler facts file is malformed'
  const { ids, files } = v as { ids: string[]; files: string[] }
  const okCall = (c: unknown): boolean => Array.isArray(c) && c.length === 4 && isInt(c[0], ids.length) && isInt(c[1], ids.length) && isInt(c[2], files.length) && Number.isInteger(c[3])
  const okOpaque = (c: unknown): boolean => Array.isArray(c) && c.length === 2 && isInt(c[0], files.length) && Number.isInteger(c[1])
  if (!v.calls.every(okCall) || !v.opaque.every(okOpaque)) return 'Compiler facts file is malformed'
  return v as unknown as Sidecar
}

/** Why a sidecar does not belong to the open crate, or null. `version` is the crate's Cargo.toml version when known. */
export function sidecarMismatch(s: Sidecar, rootId: string, version: string | null): string | null {
  if (s.crate.name !== rootId) return `Compiler facts are for crate ${s.crate.name}, not ${rootId}`
  if (s.crate.version && version && s.crate.version !== version) return `Compiler facts are for ${s.crate.name} ${s.crate.version}, the open crate is ${version}`
  return null
}

/** `version = "x"` of the `[package]` table; null when absent (for example inherited from a workspace). */
export function cargoVersion(cargoToml: string | undefined): string | null {
  const pkg = /^\[package\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(cargoToml ?? '')
  return pkg ? (/^version\s*=\s*"([^"]*)"/m.exec(pkg[1])?.[1] ?? null) : null
}
