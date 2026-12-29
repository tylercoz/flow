import { describe, expect, it } from 'vitest'
import { compileProject, compileSource } from './compileSource'
describe('compileProject', () => {
  it('lets one file use what another declares, whichever comes first', () => {
    const { workspace, diagnostics } = compileProject([
      { name: 'main.flow', text: 'diagram Main { Customer -> Auth.credentials }' },
      { name: 'auth.flow', text: 'component Auth { in credentials : string }' },
      { name: 'people.flow', text: 'user Customer' },
    ])
    expect(diagnostics).toEqual([])
    expect(workspace!.root.links).toHaveLength(1)
  })
  it('gives the same chart as the files joined into one text', () => {
    const parts = ['user A\ndatabase B', 'diagram Main { A -> B "reads" }']
    const split = compileProject(parts.map((text, i) => ({ name: `${i}.flow`, text }))).workspace!
    const joined = compileSource(parts.join('\n')).workspace!
    expect(split.root.placements.map((p) => p.id)).toEqual(joined.root.placements.map((p) => p.id))
    expect(split.root.links.map((l) => l.id)).toEqual(joined.root.links.map((l) => l.id))
  })
  it('names the file of each problem', () => {
    const { diagnostics } = compileProject([
      { name: 'a.flow', text: 'user A' },
      { name: 'b.flow', text: 'user A' },
    ])
    expect(diagnostics.map((d) => [d.range.file, d.range.line])).toEqual([['b.flow', 1]])
  })
  it('allows one project line, in any file', () => {
    const ok = compileProject([
      { name: 'a.flow', text: 'user A' },
      { name: 'b.flow', text: 'project "Shop"' },
    ])
    expect(ok.workspace!.project.name).toBe('Shop')
    const twice = compileProject([
      { name: 'a.flow', text: 'project "One"' },
      { name: 'b.flow', text: 'project "Two"' },
    ])
    expect(twice.diagnostics).toHaveLength(1)
    expect(twice.diagnostics[0].range.file).toBe('b.flow')
    expect(twice.diagnostics[0].message).toContain('a.flow')
  })
  it('compiles no files to an empty workspace', () => {
    expect(compileProject([]).workspace!.resources.all).toEqual([])
  })
})
