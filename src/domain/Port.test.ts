import { describe, expect, it } from 'vitest'
import { portNodeHandleIds } from './Port'
import { SIDE_PORTS } from './ResourceKinds'

describe('portNodeHandleIds', () => {
  it('lets an input port start Links only', () => {
    expect(portNodeHandleIds('input', 'source')).toEqual(SIDE_PORTS)
    expect(portNodeHandleIds('input', 'target')).toEqual([])
  })
  it('lets exception and log port nodes end Links only, like an output', () => {
    for (const role of ['exception', 'log'] as const) {
      expect(portNodeHandleIds(role, 'target')).toEqual(SIDE_PORTS)
      expect(portNodeHandleIds(role, 'source')).toEqual([])
    }
  })
  it('lets a local variable start and end Links, while environment and configuration only start them', () => {
    expect(portNodeHandleIds('local', 'source')).toEqual(SIDE_PORTS)
    expect(portNodeHandleIds('local', 'target')).toEqual(SIDE_PORTS)
    for (const role of ['environment', 'configuration'] as const) {
      expect(portNodeHandleIds(role, 'source')).toEqual(SIDE_PORTS)
      expect(portNodeHandleIds(role, 'target')).toEqual([])
    }
  })
  it('lets an output port end Links only', () => {
    expect(portNodeHandleIds('output', 'target')).toEqual(SIDE_PORTS)
    expect(portNodeHandleIds('output', 'source')).toEqual([])
  })
})
