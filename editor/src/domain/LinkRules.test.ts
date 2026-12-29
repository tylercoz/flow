import { describe, expect, it } from 'vitest'
import { checkLink } from './LinkRules'
import { handleIds, SIDE_PORTS, type ResourceKind } from './ResourceKinds'

const ports = { inputs: [{ id: 'in1' }], outputs: [{ id: 'out1' }] }
const sourceOf = (kind: ResourceKind) => handleIds(kind, kind === 'component' ? ports : null, 'source')
const targetOf = (kind: ResourceKind) => handleIds(kind, kind === 'component' ? ports : null, 'target')
const sided: ResourceKind[] = ['database', 'user', 'artifact', 'input-object']

describe('handleIds of a component', () => {
  it('lists exception and log ids as source handles and leaves the target handles alone', () => {
    const withChannels = { ...ports, exceptionIds: ['ex1'], logIds: ['lg1'] }
    expect(handleIds('component', withChannels, 'source')).toEqual(['out1', 'ex1', 'lg1', ...SIDE_PORTS])
    expect(handleIds('component', withChannels, 'target')).toEqual(['in1', ...SIDE_PORTS])
  })
})
describe('checkLink', () => {
  it('accepts a Component output to a Component input', () => {
    expect(checkLink(sourceOf('component'), 'out1', targetOf('component'), 'in1')).toBeNull()
  })

  it('rejects Component ports used in the wrong role or unknown', () => {
    const [s, t] = [sourceOf('component'), targetOf('component')]
    expect(checkLink(s, 'in1', t, 'in1')?.code).toBe('INVALID_PORT')
    expect(checkLink(s, 'out1', t, 'out1')?.code).toBe('INVALID_PORT')
    expect(checkLink(s, 'nope', t, 'in1')?.code).toBe('INVALID_PORT')
  })

  it.each(sided)('accepts every side id in both roles for %s', (kind) => {
    for (const side of SIDE_PORTS) {
      expect(checkLink(sourceOf(kind), side, targetOf('component'), 'in1')).toBeNull()
      expect(checkLink(sourceOf('component'), 'out1', targetOf(kind), side)).toBeNull()
    }
  })

  it.each(sided)('rejects an unknown side id and the retired read and write handles for %s', (kind) => {
    expect(checkLink(sourceOf(kind), 'middle', targetOf('component'), 'in1')?.code).toBe('INVALID_PORT')
    expect(checkLink(sourceOf('component'), 'out1', targetOf(kind), 'read')?.code).toBe('INVALID_PORT')
    expect(checkLink(sourceOf(kind), 'write', targetOf('component'), 'in1')?.code).toBe('INVALID_PORT')
  })

  it('accepts Placement to Placement for every kind pair with valid handles', () => {
    for (const a of sided) {
      for (const b of sided) {
        expect(checkLink(sourceOf(a), 'top', targetOf(b), 'bottom')).toBeNull()
      }
    }
  })
  it('reports which end is invalid', () => {
    expect(checkLink(sourceOf('component'), 'bad', targetOf('component'), 'in1')?.message).toMatch(/source/)
    expect(checkLink(sourceOf('component'), 'out1', targetOf('component'), 'bad')?.message).toMatch(/target/)
  })
})
