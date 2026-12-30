import { describe, expect, it } from 'vitest'
import { compileProject } from '../language/compileSource'
import { STARTER_FILES } from './starter'

// The Playwright specs as text. The glob also tells which spec files exist.
const specs = import.meta.glob('../../e2e/*.spec.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

// Static scan: no browser, so a title is read from the text of `test('title'` or a template with ${scheme}.
// shortcut: only the dark/light loop is expanded; another ${...} title fails with a message, extend titlesOf then.
const TITLE = /^\s*test\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`)/gm
const SCHEMES = ['dark', 'light']

function titlesOf(source: string): string[] {
  const titles: string[] = []
  for (const m of source.matchAll(TITLE)) {
    const raw = m[1] ?? m[2] ?? m[3]
    const text = raw.replace(/\\(.)/g, '$1')
    if (!text.includes('${')) titles.push(text)
    else if (text.includes('${scheme}') && !text.replace(/\$\{scheme\}/g, '').includes('${')) for (const s of SCHEMES) titles.push(text.replaceAll('${scheme}', s))
    else throw new Error(`The title ${text} has a template this test cannot expand; teach titlesOf in e2eViews.test.ts`)
  }
  return titles
}

const expected = Object.entries(specs).flatMap(([path, source]) => titlesOf(source).map((title) => ({ title, file: `e2e/${path.split('/').pop()}` })))

const { workspace, diagnostics } = compileProject(STARTER_FILES)
const views = (workspace?.diagrams ?? []).filter((d) => d.e2e)

describe('the starter e2e views', () => {
  it('compile with no diagnostics', () => {
    expect(diagnostics).toEqual([])
  })
  it('find the Playwright tests', () => {
    expect(expected.length).toBeGreaterThan(30)
  })
  it('have one view per Playwright test, named by its title and pointing at its spec', () => {
    const have = views.map((v) => `${v.e2e!.file}: ${v.name}`)
    const want = expected.map((t) => `${t.file}: ${t.title}`)
    const missing = want.filter((w) => !have.includes(w))
    const extra = have.filter((h) => !want.includes(h))
    const twice = have.filter((h, i) => have.indexOf(h) !== i)
    expect({ missing: missing.map((m) => `no e2e view for the test ${m}`), extra: extra.map((e) => `no Playwright test for the view ${e}`), twice }).toEqual({ missing: [], extra: [], twice: [] })
  })
  it('exist in the same count as the tests', () => {
    expect(views).toHaveLength(expected.length)
  })
  it('point at spec files that exist', () => {
    const files = new Set(Object.keys(specs).map((p) => `e2e/${p.split('/').pop()}`))
    expect(views.filter((v) => !files.has(v.e2e!.file)).map((v) => `${v.name}: ${v.e2e!.file}`)).toEqual([])
  })
  it('show 2 or more steps and 3 to 8 nodes each', () => {
    const bad = views.flatMap((v) => {
      const nodes = v.diagram.placements.length + v.diagram.shapes.length
      const links = v.diagram.links.length
      return links < 2 || nodes < 3 || nodes > 8 ? [`${v.name}: ${links} links, ${nodes} nodes`] : []
    })
    expect(bad).toEqual([])
  })
})
