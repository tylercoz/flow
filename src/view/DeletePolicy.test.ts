import { describe, expect, it } from 'vitest'
import type { DeleteTarget } from './DeleteFlow'
import { DeletePolicy } from './DeletePolicy'

const nodes = (n: number): DeleteTarget[] => Array.from({ length: n }, (_, i) => ({ kind: i % 2 ? 'shape' : 'placement', id: `n${i}` }))
const none = () => 0

describe('DeletePolicy', () => {
  it('skips confirmation below five nodes with no contents lost', () => {
    expect(DeletePolicy.needsConfirmation(nodes(4), none)).toBe(false)
  })
  it('requires confirmation at five nodes, counting placements and shapes together', () => {
    expect(DeletePolicy.needsConfirmation(nodes(5), none)).toBe(true)
  })
  it('does not count links towards the node threshold', () => {
    const links: DeleteTarget[] = Array.from({ length: 6 }, (_, i) => ({ kind: 'link', id: `l${i}` }))
    expect(DeletePolicy.needsConfirmation([...nodes(4), ...links], none)).toBe(false)
  })
  it('requires confirmation when a target takes component contents with it', () => {
    expect(DeletePolicy.needsConfirmation(nodes(1), () => 3)).toBe(true)
  })
})
