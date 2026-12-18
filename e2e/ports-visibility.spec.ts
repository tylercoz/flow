import { expect, node, test, dragBetween } from './fixtures'
test('hiding a port removes its node and links, and one Undo brings them back', async ({ page, seed }) => {
  await seed((w) => {
    const c = w.createPlacedResource(w.root, { kind: 'component', name: 'foo' }, { x: 100, y: 100 })
    const def = w.root.resourceOf(c.id)!.definition!
    w.setPorts(w.root.resourceOf(c.id)!.id, 'inputs', [{ name: 'build', typeIds: [] }])
    w.createPlacedResource(def.diagram, { kind: 'database', name: 'inner-db' }, { x: 500, y: 300 })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Open component' }).click()
  await page.getByRole('button', { name: 'Ports' }).click()
  const list = page.getByRole('group', { name: 'Port visibility' })
  await list.getByRole('checkbox', { name: 'Show build' }).check()
  const port = page.locator('.react-flow__node-port', { hasText: 'build' })
  await expect(port).toBeVisible()
  await dragBetween(page, port.locator('.react-flow__handle.source').first(), node(page, 'inner-db').locator('.react-flow__handle[data-handleid="left"]').first())
  await expect(page.locator('.react-flow__edge')).toHaveCount(1)
  // The list closes on any press outside it, including the drag above.
  await page.getByRole('button', { name: 'Ports' }).click()
  await list.getByRole('checkbox', { name: 'Show build' }).uncheck()
  await expect(port).toHaveCount(0)
  await expect(page.locator('.react-flow__edge')).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(port).toBeVisible()
  await expect(page.locator('.react-flow__edge')).toHaveCount(1)
})
