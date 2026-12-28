import { describe, expect, it } from 'vitest'
import { ConfigEntryRules } from './ConfigEntryRules'

const bad = (e: Parameters<typeof ConfigEntryRules.check>[0], f = '') => expect(() => ConfigEntryRules.check(e, f)).toThrow(expect.objectContaining({ code: 'INVALID_CONFIG_ENTRY' }))

describe('ConfigEntryRules.check', () => {
  it('accepts a default among the options, or with no options, or none at all', () => {
    ConfigEntryRules.check({ options: ['a', 'b'], default: 'a' }, '')
    ConfigEntryRules.check({ default: 'x' }, '')
    ConfigEntryRules.check({ options: ['a'], default: '' }, '')
    ConfigEntryRules.check({}, '')
  })
  it('rejects a default outside the options, and duplicate or empty options', () => {
    bad({ options: ['a'], default: 'b' })
    bad({ options: ['a', 'a'] })
    bad({ options: [''] })
  })
  it('allows a section only for ini or toml, ignoring case and a leading dot', () => {
    ConfigEntryRules.check({ section: 's' }, '.INI')
    ConfigEntryRules.check({ section: 's' }, 'toml')
    ConfigEntryRules.check({ section: '' }, 'json')
    bad({ section: 's' }, 'json')
    bad({ section: 's' }, '')
  })
})
