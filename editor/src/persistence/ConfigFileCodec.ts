// Reads and writes `.env` and `.ini` configuration files.
//
// Supported value alphabet for a lossless round trip: any text. Values with whitespace, `#`, quotes,
// backslashes or line breaks are written double-quoted with `\\`, `\"`, `\n` and `\r` escapes, and parsed back.
// Single-quoted values are read literally. Keys must match KEY_PATTERN.
export type FileFormat = 'env' | 'ini'
export type ParsedEntry = { key: string; default: string; section?: string }
export type ParseResult = { entries: ParsedEntry[]; skipped: number }
export type FormatEntry = { key: string; default?: string; section?: string }

const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_.-]*$/
const ESCAPES: Record<string, string> = { n: '\n', r: '\r', '"': '"', '\\': '\\' }

/** Reads a double-quoted body starting after the opening quote; null when the quote never closes. */
function readDoubleQuoted(text: string): string | null {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') return out
    if (c === '\\' && i + 1 < text.length) {
      const next = text[i + 1]
      out += ESCAPES[next] ?? c + next
      i++
    } else out += c
  }
  return null
}

function readQuoted(text: string): string | null {
  if (text.startsWith('"')) return readDoubleQuoted(text.slice(1))
  if (text.startsWith("'")) {
    const end = text.indexOf("'", 1)
    return end < 0 ? null : text.slice(1, end)
  }
  return null
}

function envValue(raw: string): string {
  const text = raw.trim()
  const quoted = readQuoted(text)
  if (quoted !== null) return quoted
  const comment = text.search(/(^|\s)#/)
  return (comment < 0 ? text : text.slice(0, comment)).trim()
}

// Inline comments are not recognised in .ini, because `;` and `#` are common inside values.
function iniValue(raw: string): string {
  const text = raw.trim()
  return readQuoted(text) ?? text
}

function parseEnv(text: string): ParseResult {
  const entries: ParsedEntry[] = []
  let skipped = 0
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line === '' || line.startsWith('#')) continue
    const body = line.replace(/^export\s+/, '')
    const eq = body.indexOf('=')
    const key = eq < 0 ? '' : body.slice(0, eq).trim()
    if (!KEY_PATTERN.test(key)) {
      skipped++
      continue
    }
    entries.push({ key, default: envValue(body.slice(eq + 1)) })
  }
  return { entries, skipped }
}

function parseIni(text: string): ParseResult {
  const entries: ParsedEntry[] = []
  let skipped = 0
  let section: string | undefined
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line === '' || line.startsWith(';') || line.startsWith('#')) continue
    if (line.startsWith('[')) {
      const name = line.endsWith(']') ? line.slice(1, -1).trim() : ''
      if (name === '') skipped++
      else section = name
      continue
    }
    const sep = line.search(/[=:]/)
    const key = sep < 0 ? '' : line.slice(0, sep).trim()
    if (!KEY_PATTERN.test(key)) {
      skipped++
      continue
    }
    const entry: ParsedEntry = { key, default: iniValue(line.slice(sep + 1)) }
    if (section !== undefined) entry.section = section
    entries.push(entry)
  }
  return { entries, skipped }
}

export function parse(text: string, format: FileFormat): ParseResult {
  return format === 'env' ? parseEnv(text) : parseIni(text)
}

function quoteIfNeeded(value: string): string {
  if (!/[\s#"'\\]/.test(value)) return value
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
  return `"${escaped}"`
}

function line(entry: FormatEntry): string {
  return `${entry.key}=${quoteIfNeeded(entry.default ?? '')}`
}

export function format(entries: readonly FormatEntry[], fileFormat: FileFormat): string {
  if (fileFormat === 'env') return entries.map((e) => line(e) + '\n').join('')
  const groups = new Map<string | undefined, string[]>([[undefined, []]])
  for (const entry of entries) {
    const lines = groups.get(entry.section) ?? []
    lines.push(line(entry))
    groups.set(entry.section, lines)
  }
  const blocks: string[] = []
  for (const [section, lines] of groups) {
    if (lines.length === 0) continue
    blocks.push((section === undefined ? '' : `[${section}]\n`) + lines.join('\n') + '\n')
  }
  return blocks.join('\n')
}
