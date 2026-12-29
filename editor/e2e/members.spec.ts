import { expect, node, pane, test } from './fixtures'
test('a directory takes a path and artifact members through the Members dialog', async ({ page, seed }) => {
  await seed((w) => {
    const typeId = w.addType('text').id
    w.createPlacedResource(w.root, { kind: 'artifact', name: 'main.ts', typeId }, { x: 100, y: 300 })
    w.createPlacedResource(w.root, { kind: 'artifact', name: 'util.ts', typeId }, { x: 300, y: 300 })
  })
  await page.goto('/')
  await pane(page).click({ button: 'right', position: { x: 300, y: 80 } })
  await page.getByRole('menuitem', { name: 'Add resource' }).click()
  await page.getByRole('menuitem', { name: 'Directory' }).click()
  await page.getByLabel('New resource name').fill('src')
  await page.getByRole('button', { name: 'Create directory' }).click()
  const dir = node(page, 'src').first()
  await expect(dir).toBeVisible()
  await dir.click()
  const sidebar = page.getByRole('complementary', { name: 'Sidebar' })
  await sidebar.getByLabel('Path').fill('app/src/')
  await expect(dir).toContainText('app/src/')
  await sidebar.getByRole('button', { name: 'Edit' }).first().click()
  const dialog = page.getByRole('dialog', { name: /Members of/ })
  await dialog.getByLabel('Members').selectOption({ label: 'main.ts' })
  await dialog.getByLabel('Members').selectOption({ label: 'util.ts' })
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dir.locator('.placement-entries')).toContainText('main.ts')
  await expect(dir.locator('.placement-entries')).toContainText('util.ts')
})
test('a directory cannot contain itself', async ({ page, seed }) => {
  await seed((w) => {
    const outer = w.createPlacedResource(w.root, { kind: 'directory', name: 'outer' }, { x: 100, y: 100 })
    const inner = w.createPlacedResource(w.root, { kind: 'directory', name: 'inner' }, { x: 400, y: 100 })
    w.setMembers(w.root.resourceOf(outer.id)!.id, [w.root.resourceOf(inner.id)!.id])
  })
  await page.goto('/')
  // Inner is already inside outer, so outer may not become a member of inner, and neither may be its own member.
  // The outer directory also shows "inner" as a member, so the node is picked by its own name.
  await page.locator('.react-flow__node', { has: page.locator('.placement-name', { hasText: /^inner$/ }) }).click()
  const sidebar = page.getByRole('complementary', { name: 'Sidebar' })
  await sidebar.getByRole('button', { name: 'Edit' }).first().click()
  const options = await page.getByRole('dialog', { name: /Members of/ }).getByLabel('Members').locator('option').allTextContents()
  expect(options).not.toContain('inner')
  expect(options).not.toContain('outer')
})
test('a library lists its member components', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'component', name: 'parser' }, { x: 100, y: 300 })
    const lib = w.createPlacedResource(w.root, { kind: 'library', name: 'toolbox' }, { x: 400, y: 100 })
    const parser = w.root.placements.find((p) => w.root.resourceOf(p.id)?.name === 'parser')!
    w.setMembers(w.root.resourceOf(lib.id)!.id, [w.root.resourceOf(parser.id)!.id])
  })
  await page.goto('/')
  await expect(node(page, 'toolbox').locator('.placement-entries')).toContainText('parser')
  await expect(node(page, 'toolbox').locator('.react-flow__handle')).toHaveCount(8)
})
