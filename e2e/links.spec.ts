import { expect, test } from './fixtures'

// Regression: the curve ignored the target side and ended pointing down into a port on the left of a component.
test('a link into an input port arrives horizontally', async ({ page, seed }) => {
  await seed((w) => {
    const config = w.createPlacedResource(w.root, { kind: 'configuration', name: 'config' }, { x: 0, y: 200 })
    const component = w.createPlacedResource(w.root, { kind: 'component', name: 'foo' }, { x: 500, y: 100 })
    const resourceId = w.root.resourceOf(component.id)!.id
    w.setPorts(resourceId, 'inputs', [{ name: 'build', typeIds: [] }])
    const portId = w.resources.get(resourceId)!.definition!.inputs[0].id
    w.root.addLink(config.id, component.id, 'right', portId)
  })
  await page.goto('/')
  const path = page.locator('.react-flow__edge-path').first()
  await expect(path).toBeVisible()
  // The direction of the last few pixels of the drawn path, measured in the browser.
  const { dx, dy } = await path.evaluate((el) => {
    const p = el as SVGPathElement
    const length = p.getTotalLength()
    const end = p.getPointAtLength(length)
    const before = p.getPointAtLength(length - 6)
    return { dx: end.x - before.x, dy: end.y - before.y }
  })
  expect(Math.abs(dx), 'moves right into the port').toBeGreaterThan(Math.abs(dy) * 3)
  expect(dx).toBeGreaterThan(0)
})
