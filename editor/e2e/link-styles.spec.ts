import type { Page } from '@playwright/test'
import { expect, node, test, dragBetween } from './fixtures'
import type { Workspace } from '../src/domain/Workspace'
const side = (page: Page, text: string, which = 'right') => node(page, text).locator(`.react-flow__handle[data-handleid="${which}"]`).last()
const edgePaths = (page: Page) => page.locator('.react-flow__edge-path')
test('a link dragged between side handles is dashed, a port link is solid', async ({ page, seed }) => {
  await seed((w) => {
    const a = w.createPlacedResource(w.root, { kind: 'component', name: 'foo' }, { x: 100, y: 100 })
    w.createPlacedResource(w.root, { kind: 'database', name: 'orders' }, { x: 600, y: 100 })
    const cfg = w.createPlacedResource(w.root, { kind: 'configuration', name: 'cfg' }, { x: 100, y: 400 })
    const rid = w.root.resourceOf(a.id)!.id
    w.setPorts(rid, 'inputs', [{ name: 'build', typeIds: [] }])
    w.root.addLink(cfg.id, a.id, 'right', w.resources.get(rid)!.definition!.inputs[0].id)
  })
  await page.goto('/')
  await expect(edgePaths(page)).toHaveCount(1)
  expect(await edgePaths(page).first().evaluate((el) => getComputedStyle(el).strokeDasharray), 'port link').toBe('none')
  // Side handles are only styled visible on hover, but they are always in the DOM, so the drag starts on them directly.
  await dragBetween(page, side(page, 'foo'), side(page, 'orders', 'left'))
  await expect(edgePaths(page)).toHaveCount(2)
  const dashes = await edgePaths(page).evaluateAll((els) => els.map((el) => getComputedStyle(el).strokeDasharray))
  expect(dashes.filter((d) => d !== 'none'), 'exactly the side-handle link is dashed').toHaveLength(1)
})
function localVariable(w: Workspace) {
  const c = w.createPlacedResource(w.root, { kind: 'component', name: 'foo' }, { x: 100, y: 100 })
  const def = w.root.resourceOf(c.id)!.definition!
  def.setLocalVariables([{ name: 'counter', typeIds: [], nullable: false, format: '' }])
  const inner = def.diagram
  w.createPlacedResource(inner, { kind: 'database', name: 'src-db' }, { x: 100, y: 100 })
  w.createPlacedResource(inner, { kind: 'database', name: 'dst-db' }, { x: 100, y: 400 })
}
test('a local variable port node accepts a link into it and starts one out of it', async ({ page, seed }) => {
  await seed(localVariable)
  await page.goto('/')
  await page.getByRole('button', { name: 'Open component' }).click()
  await page.getByRole('button', { name: 'Ports' }).click()
  await page.getByRole('checkbox', { name: 'Show counter' }).check()
  const variable = page.locator('.react-flow__node-port', { hasText: 'counter' })
  await expect(variable).toBeVisible()
  // Moved clear of the databases so neither drag ends on the wrong node.
  const box = (await variable.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(700, 300, { steps: 8 })
  await page.mouse.up()
  const handle = (n: ReturnType<Page['locator']>, which: string) => n.locator(`.react-flow__handle[data-handleid="${which}"]`).last()
  await dragBetween(page, handle(node(page, 'src-db'), 'right'), handle(variable, 'left'))
  await expect(edgePaths(page)).toHaveCount(1)
  await dragBetween(page, handle(variable, 'right'), handle(node(page, 'dst-db'), 'right'))
  await expect(edgePaths(page)).toHaveCount(2)
})
test('two links into one input port share their final segment', async ({ page, seed }) => {
  await seed((w) => {
    const c = w.createPlacedResource(w.root, { kind: 'component', name: 'foo' }, { x: 600, y: 200 })
    const rid = w.root.resourceOf(c.id)!.id
    w.setPorts(rid, 'inputs', [{ name: 'build', typeIds: [] }])
    const portId = w.resources.get(rid)!.definition!.inputs[0].id
    const a = w.createPlacedResource(w.root, { kind: 'configuration', name: 'cfg-a' }, { x: 50, y: 50 })
    const b = w.createPlacedResource(w.root, { kind: 'configuration', name: 'cfg-b' }, { x: 50, y: 450 })
    w.root.addLink(a.id, c.id, 'right', portId)
    w.root.addLink(b.id, c.id, 'right', portId)
  })
  await page.goto('/')
  await expect(edgePaths(page)).toHaveCount(2)
  const ends = await edgePaths(page).evaluateAll((els) =>
    els.map((el) => {
      const p = el as SVGPathElement
      const len = p.getTotalLength()
      // The last 20px of each path, sampled, must coincide for the lines to be one.
      return [20, 15, 10, 5, 0].map((d) => { const pt = p.getPointAtLength(len - d); return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}` })
    }),
  )
  expect(ends[0]).toEqual(ends[1])
})
