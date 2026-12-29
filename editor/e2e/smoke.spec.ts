import { expect, node, pane, test } from './fixtures'

test('the app opens on an empty diagram', async ({ page }) => {
  await page.goto('/')
  await expect(pane(page)).toBeVisible()
  await expect(page.locator('.react-flow__node')).toHaveCount(0)
})

test('the canvas menu creates a resource, undo removes it, redo brings it back', async ({ page }) => {
  await page.goto('/')
  await pane(page).click({ button: 'right', position: { x: 300, y: 300 } })
  await page.getByRole('menuitem', { name: 'Add resource' }).click()
  await page.getByRole('menuitem', { name: 'Database' }).click()
  await page.getByLabel('New resource name').fill('orders')
  await page.getByRole('button', { name: 'Create database' }).click()
  await expect(node(page, 'orders')).toBeVisible()

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(node(page, 'orders')).toHaveCount(0)
  await page.getByRole('button', { name: 'Redo' }).click()
  await expect(node(page, 'orders')).toBeVisible()
})

test('the workspace survives a reload', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'user', name: 'customer' }, { x: 100, y: 100 })
  })
  await page.goto('/')
  await expect(node(page, 'customer')).toBeVisible()
  await page.reload()
  await expect(node(page, 'customer')).toBeVisible()
})
