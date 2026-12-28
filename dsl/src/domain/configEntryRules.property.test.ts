// Feature: feature-batch-1, Property 5: Config entry options
// Validates: Requirements 17.2
import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { ConfigEntryRules } from './ConfigEntryRules'
import { DomainError } from './DomainError'

const alphabet = fc.constantFrom('', 'a', 'b', 'c')

// Reference model of the documented rules: options are non-empty and unique, a non-empty default must be one of
// the options when options exist, and a section needs an ini or toml format (leading dot and case ignored).
function accepts(options: string[], def: string | undefined, section: string | undefined, format: string): boolean {
  if (options.includes('')) return false
  if (new Set(options).size !== options.length) return false
  if (options.length > 0 && def && !options.includes(def)) return false
  if (section && !['ini', 'toml'].includes(format.trim().toLowerCase().replace(/^\./, ''))) return false
  return true
}

describe('Property 5: Config entry options', () => {
  it('accepts an entry exactly when the reference rules do', () => {
    fc.assert(
      fc.property(
        fc.array(alphabet, { maxLength: 4 }),
        fc.option(alphabet, { nil: undefined }),
        fc.option(fc.constantFrom('', 'main'), { nil: undefined }),
        fc.constantFrom('', 'ini', '.ini', 'TOML', 'env'),
        (options, def, section, format) => {
          let error: unknown
          try {
            ConfigEntryRules.check({ options, default: def, section }, format)
          } catch (e) {
            error = e
          }
          if (accepts(options, def, section, format)) {
            expect(error).toBeUndefined()
          } else {
            expect(error).toBeInstanceOf(DomainError)
            expect((error as DomainError).code).toBe('INVALID_CONFIG_ENTRY')
          }
        },
      ),
      { numRuns: 200 },
    )
  })
})
