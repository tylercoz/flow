import { expect, test } from './fixtures'

// Regression: the global input rule stretched each checkbox and squeezed the port names to zero width.
test('the Ports list shows port names and showing one adds its node', async ({ page, seed }) => {
  await seed((w) => {
    const component = w.createPlacedResource(w.root, { kind: 'component', name: 'foo' }, { x: 200, y: 100 })
    const resourceId = w.root.resourceOf(component.id)!.id
    w.setPorts(resourceId, 'inputs', [{ name: 'search directories', typeIds: [] }])
    w.setPorts(resourceId, 'outputs', [{ name: 'results', typeIds: [] }])
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Open component' }).click()
  await page.getByRole('button', { name: 'Ports' }).click()

  const list = page.getByRole('group', { name: 'Port visibility' })
  for (const name of ['search directories', 'results']) {
    const label = list.locator('.port-choice-name', { hasText: name })
    await expect(label).toBeVisible()
    expect((await label.boundingBox())!.width, `"${name}" has room to show`).toBeGreaterThan(40)
  }

  await list.getByRole('checkbox', { name: 'Show results' }).check()
  await expect(page.locator('.react-flow__node-port', { hasText: 'results' })).toBeVisible()
})
