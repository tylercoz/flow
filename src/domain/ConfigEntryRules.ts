import type { NewConfigEntry } from './ConfigEntry'
import { DomainError } from './DomainError'

const SECTION_FORMATS = new Set(['ini', 'toml'])

export const ConfigEntryRules = {
  // `format` is the free-text format of the configuration; ".INI" counts as ini.
  check(entry: Pick<NewConfigEntry, 'options' | 'default' | 'section'>, format: string): void {
    const options = entry.options ?? []
    if (options.some((o) => o === '')) throw new DomainError('INVALID_CONFIG_ENTRY', 'An option cannot be empty.')
    if (new Set(options).size !== options.length) throw new DomainError('INVALID_CONFIG_ENTRY', 'Options must be unique.')
    // A default with no options is free text, so only a restricted entry constrains it.
    if (options.length > 0 && entry.default && !options.includes(entry.default)) {
      throw new DomainError('INVALID_CONFIG_ENTRY', 'The default must be one of the options.')
    }
    if (entry.section && !SECTION_FORMATS.has(format.trim().toLowerCase().replace(/^\./, ''))) {
      throw new DomainError('INVALID_CONFIG_ENTRY', 'Sections need an ini or toml format.')
    }
  },
}
