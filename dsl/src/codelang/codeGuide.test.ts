import { describe, expect, it } from 'vitest'
import guide from '../../docs/code-dsl-guide.md?raw'
import { printFactList } from '../printer/printFactList'
import { compileCode } from './compileCode'

// Blocks fenced as ```flow-code must compile without problems and survive print then compile.
const blocks = [...guide.matchAll(/```flow-code\r?\n([\s\S]*?)```/g)].map((m) => m[1])

describe('code-dsl-guide.md', () => {
  it('has examples', () => {
    expect(blocks.length).toBeGreaterThan(0)
  })

  it.each(blocks.map((text, i) => [i + 1, text] as const))('example %i compiles and prints back', (_n, text) => {
    const first = compileCode([{ name: 'a.flow', text }])
    expect(first.diagnostics).toEqual([])
    const second = compileCode([{ name: 'a.flow', text: printFactList(first.factList) }])
    expect(second.diagnostics).toEqual([])
    expect(second.factList).toEqual(first.factList)
  })
})