import { describe, expect, it } from 'vitest'
import { formatForFileName, parseConfigImport } from './configImport'
describe('configImport', () => {
  it('appends parsed env entries and reports skipped lines', () => {
    const existing = [{ key: 'A', typeIds: [], note: '' }]
    const r = parseConfigImport('B=2\nnot a line\n', 'env', existing)
    expect(r.entries).toEqual([existing[0], { key: 'B', default: '2', typeIds: [], note: '' }])
    expect(r.skipped).toBe(1)
    expect(r.hasSections).toBe(false)
  })
  it('keeps ini sections', () => {
    const r = parseConfigImport('[db]\nhost=x\n', 'ini', [])
    expect(r.entries).toEqual([{ key: 'host', default: 'x', typeIds: [], note: '', section: 'db' }])
    expect(r.hasSections).toBe(true)
  })
  it('chooses the format from the extension', () => {
    expect(formatForFileName('a.INI')).toBe('ini')
    expect(formatForFileName('.env')).toBe('env')
  })
})
