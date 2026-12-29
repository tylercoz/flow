import { describe, expect, it } from 'vitest'
import { compileSource } from '../language/compileSource'
import { toEdges } from './DiagramProjector'
const TEXT = `component A { out o : string out p : string }
component B { in i : string in j : string }
diagram Main {
  A.o -> B.i "one"
  A.p -> B.j "two"
  B -> A
}`
// B sits left of A, so every link from A to B runs back, and B -> A runs forward.
function edges() {
  const diagram = compileSource(TEXT).workspace!.root
  const [a, b] = [diagram.links[0].sourceId, diagram.links[0].targetId]
  const layout = new Map([
    [a, { x: 400, y: 0, width: 100, height: 100 }],
    [b, { x: 0, y: 50, width: 100, height: 100 }],
  ])
  return toEdges(diagram, null, layout)
}
describe('toEdges back links', () => {
  it('puts each port back link in its own lane below the lowest node', () => {
    const [one, two] = edges()
    expect(one.data).toMatchObject({ back: true, backLane: { lane: 0, bottom: 150 } })
    expect(two.data).toMatchObject({ back: true, backLane: { lane: 1, bottom: 150 } })
    expect(one.markerEnd).toMatchObject({ color: 'var(--backlink)' })
  })
  it('leaves a forward link without lane or colour', () => {
    const forward = edges()[2]
    expect(forward.data).toMatchObject({ back: false, backLane: undefined })
    expect(forward.markerEnd).not.toHaveProperty('color')
  })
})
