import type { NewConfigEntry } from '../domain/ConfigEntry'
import { parse, type FileFormat } from '../persistence/ConfigFileCodec'
// `.ini` files are read as ini; `.env` and anything else as env.
export const formatForFileName = (name: string): FileFormat => (name.toLowerCase().endsWith('.ini') ? 'ini' : 'env')
// Appends the parsed entries after the existing ones. `hasSections` tells the caller to switch the resource format to ini.
export function parseConfigImport(text: string, format: FileFormat, existing: readonly NewConfigEntry[]): { entries: NewConfigEntry[]; skipped: number; hasSections: boolean } {
  const parsed = parse(text, format)
  const added: NewConfigEntry[] = parsed.entries.map((e) => ({ key: e.key, default: e.default, typeIds: [], note: '', ...(e.section ? { section: e.section } : {}) }))
  return { entries: [...existing, ...added], skipped: parsed.skipped, hasSections: added.some((e) => e.section) }
}
