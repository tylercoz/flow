import ELK from 'elkjs/lib/elk.bundled.js'
import { describe, expect, it } from 'vitest'
import { compileSource } from '../language/compileSource'
import { ElkLayoutEngine } from './ElkLayoutEngine'
import { LayoutGraphBuilder } from './LayoutGraphBuilder'
import { NodeSizes } from './NodeSizes'
const NAMES = ['Reader', 'Parser', 'Binder', 'Store', 'Ui']
const decls = (names: string[]) => names.map((n) => `component ${n}`).join('\n')
// The text order of the links is the flow; the last link closes the cycle.
const diagram = (links: string[]) => `diagram Main {\n${links.join('\n')}\n}`
// The research chart: the chain, a shortcut Binder -> Ui, and the one link that closes the cycle.
const ONE_BACK = `${decls(NAMES)}\n${diagram(['Reader -> Parser "text"', 'Parser -> Binder', 'Binder -> Store', 'Store -> Ui "done"', 'Binder -> Ui "problems"', 'Ui -> Reader "next"'])}`
const CYCLE3 = `${decls(['A', 'B', 'C'])}\n${diagram(['A -> B', 'B -> C', 'C -> A'])}`
// The names of the top-level nodes, left to right.
async function rowOf(source: string): Promise<string[]> {
  const ws = compileSource(source).workspace!
  const result = await new ElkLayoutEngine(new ELK()).layout(new LayoutGraphBuilder(new NodeSizes()).build(ws.root, null))
  const name = (resourceId: string) => ws.resources.all.find((r) => r.id === resourceId)!.name
  return ws.root.placements
    .map((p) => ({ name: name(p.resourceId), x: result.get(p.id)!.x }))
    .sort((a, b) => a.x - b.x)
    .map((n) => n.name)
}
describe('cycle breaking', () => {
  it('draws a chart with one back link in text order', async () => {
    expect(await rowOf(ONE_BACK)).toEqual(NAMES)
  })
  it('draws a three-node cycle in text order', async () => {
    expect(await rowOf(CYCLE3)).toEqual(['A', 'B', 'C'])
  })
})
