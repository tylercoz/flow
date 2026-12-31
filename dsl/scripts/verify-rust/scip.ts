// Minimal protobuf reader for the parts of a SCIP index we need (scip.proto: Index, Document, Occurrence,
// SymbolInformation). No dependency. Unknown fields are skipped.

export interface ScipOccurrence {
  readonly symbol: string
  readonly line: number // 1-based, start of the range
  readonly col: number // 0-based
  readonly isDefinition: boolean
  /** Enclosing range as 1-based first and last line, when the indexer wrote one. */
  readonly enclosing: readonly [number, number] | null
}
export interface ScipDocument { readonly path: string; readonly occurrences: readonly ScipOccurrence[]; readonly kinds: ReadonlyMap<string, number> }

class Reader {
  pos = 0
  readonly buf: Uint8Array
  readonly end: number
  constructor(buf: Uint8Array, end = buf.length) { this.buf = buf; this.end = end }
  get done(): boolean { return this.pos >= this.end }
  varint(): number {
    let result = 0
    let mul = 1
    for (;;) {
      const b = this.buf[this.pos++]
      result += (b & 0x7f) * mul
      if (b < 0x80) return result
      mul *= 128
    }
  }
  bytes(): Reader {
    const len = this.varint()
    const r = new Reader(this.buf, this.pos + len)
    r.pos = this.pos
    this.pos += len
    return r
  }
  string(): string {
    const r = this.bytes()
    return new TextDecoder().decode(this.buf.subarray(r.pos, r.end))
  }
  skip(wire: number): void {
    if (wire === 0) this.varint()
    else if (wire === 1) this.pos += 8
    else if (wire === 2) this.bytes()
    else if (wire === 5) this.pos += 4
    else throw new Error(`unsupported wire type ${wire}`)
  }
  /** A packed or single int32 field into `out`. */
  ints(wire: number, out: number[]): void {
    if (wire === 2) { const r = this.bytes(); while (!r.done) out.push(r.varint() | 0) } else out.push(this.varint() | 0)
  }
}

function readOccurrence(r: Reader): ScipOccurrence {
  const range: number[] = []
  const encl: number[] = []
  let symbol = ''
  let roles = 0
  while (!r.done) {
    const tag = r.varint()
    const field = tag >>> 3
    const wire = tag & 7
    if (field === 1) r.ints(wire, range)
    else if (field === 2) symbol = r.string()
    else if (field === 3) roles = r.varint()
    else if (field === 7) r.ints(wire, encl)
    else r.skip(wire)
  }
  const enclosing = encl.length >= 3 ? ([encl[0] + 1, (encl.length === 4 ? encl[2] : encl[0]) + 1] as const) : null
  return { symbol, line: (range[0] ?? 0) + 1, col: range[1] ?? 0, isDefinition: (roles & 1) !== 0, enclosing }
}

/** Symbol kind numbers from SymbolInformation.kind (scip.proto): 17 Function, 26 Method, 66 StaticMethod ... */
function readSymbolInfo(r: Reader): { symbol: string; kind: number } {
  let symbol = ''
  let kind = 0
  while (!r.done) {
    const tag = r.varint()
    const field = tag >>> 3
    if (field === 1) symbol = r.string()
    else if (field === 5) kind = r.varint()
    else r.skip(tag & 7)
  }
  return { symbol, kind }
}

function readDocument(r: Reader): ScipDocument {
  let path = ''
  const occurrences: ScipOccurrence[] = []
  const kinds = new Map<string, number>()
  while (!r.done) {
    const tag = r.varint()
    const field = tag >>> 3
    if (field === 1) path = r.string()
    else if (field === 2) occurrences.push(readOccurrence(r.bytes()))
    else if (field === 3) { const s = readSymbolInfo(r.bytes()); kinds.set(s.symbol, s.kind) }
    else r.skip(tag & 7)
  }
  return { path: path.replace(/\\/g, '/'), occurrences, kinds }
}

/** Reads the documents of a SCIP index file. */
export function decodeScip(bytes: Uint8Array): ScipDocument[] {
  const r = new Reader(bytes)
  const docs: ScipDocument[] = []
  while (!r.done) {
    const tag = r.varint()
    if (tag >>> 3 === 2) docs.push(readDocument(r.bytes()))
    else r.skip(tag & 7)
  }
  return docs
}

/** The last descriptor of a rust-analyzer symbol: `lib/Error#context().` gives name `context`, suffix `().`. */
export function lastDescriptor(symbol: string): { name: string; suffix: string } | null {
  const m = /([^/#.()\s]+|`[^`]+`)(\(\)\.|#|\.|!|:)$/.exec(symbol.replace(/\[[^\]]*\]/g, ''))
  return m ? { name: m[1].replace(/`/g, ''), suffix: m[2] } : null
}

/** True for a function or method symbol. */
export function isFnSymbol(symbol: string): boolean {
  return lastDescriptor(symbol)?.suffix === '().'
}
