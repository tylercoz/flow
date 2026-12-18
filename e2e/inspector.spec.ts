import { expect, test, node } from './fixtures'

const open = async (page: import('@playwright/test').Page, menu: string, item: string) => {
  await page.getByRole('button', { name: menu, exact: true }).click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}

test('an unnamed artifact shows its Data Type name once and keeps its name field empty (3.1)', async ({ page, seed }) => {
  await seed((w) => {
    const type = w.addType('Invoice')
    w.createPlacedResource(w.root, { kind: 'artifact', name: '', typeId: type.id }, { x: 200, y: 100 })
  })
  await page.goto('/')
  const n = node(page, 'Invoice')
  await expect(n).toHaveCount(1)
  await expect(n.getByText('Invoice', { exact: true })).toHaveCount(1)
  await n.click()
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('')
})

test('the Inspector splits placement and shared resource and counts placements (34.1, 34.2)', async ({ page, seed }) => {
  await seed((w) => {
    const p = w.createPlacedResource(w.root, { kind: 'database', name: 'Store' }, { x: 100, y: 100 })
    w.root.addPlacement(p.resourceId, { x: 400, y: 300 })
  })
  await page.goto('/')
  await node(page, 'Store').first().click()
  await expect(page.getByRole('heading', { name: 'This placement' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Shared resource' })).toBeVisible()
  await expect(page.getByText('2 placements')).toBeVisible()
})

test('a note shows the note icon on every placement; Example only on artifacts (14.1, 14.2, 15.1)', async ({ page, seed }) => {
  await seed((w) => {
    const type = w.addType('Doc')
    const a = w.createPlacedResource(w.root, { kind: 'artifact', name: 'Report', typeId: type.id }, { x: 100, y: 100 })
    w.root.addPlacement(a.resourceId, { x: 400, y: 100 })
    w.createPlacedResource(w.root, { kind: 'database', name: 'Store' }, { x: 100, y: 300 })
  })
  await page.goto('/')
  await node(page, 'Store').click()
  await expect(page.getByLabel('Note')).toBeVisible()
  await expect(page.getByLabel('Example')).toHaveCount(0)
  await node(page, 'Report').first().click()
  await expect(page.getByLabel('Example')).toBeVisible()
  await page.getByLabel('Example').fill('{"a": 1}\n{"b": 2}')
  await expect(page.getByLabel('Example')).toHaveValue('{"a": 1}\n{"b": 2}')
  const icons = page.locator('.react-flow__node', { hasText: 'Report' }).locator('.note-icon')
  await expect(icons).toHaveCount(0)
  await page.getByLabel('Note').fill('remember this')
  // The note belongs to the shared Resource, so both Placements show the icon.
  await expect(icons).toHaveCount(2)
})

test('a configuration shows its entry count, and the first 5 entries with Show preview (12.2, 12.3)', async ({ page, seed }) => {
  await seed((w) => {
    const p = w.createPlacedResource(w.root, { kind: 'configuration', name: 'Settings' }, { x: 200, y: 100 })
    w.setConfigEntries(
      p.resourceId,
      Array.from({ length: 7 }, (_, i) => ({ key: `key${i + 1}`, typeIds: [], note: '' })),
    )
  })
  await page.goto('/')
  const n = node(page, 'Settings')
  await expect(n.getByText('7 entries')).toBeVisible()
  await expect(n.getByText('key1', { exact: true })).toHaveCount(0)
  await n.click()
  await page.getByLabel('Show preview').check()
  for (const k of ['key1', 'key2', 'key3', 'key4', 'key5']) await expect(n.getByText(k, { exact: true })).toBeVisible()
  await expect(n.getByText('key6', { exact: true })).toHaveCount(0)
  await expect(n.getByText('7 entries')).toHaveCount(0)
})

test('annotations: add in the Inspector, mark done, filter in the panel, reveal targets (16.1, 33.1-33.3)', async ({ page, seed }) => {
  await seed((w) => {
    const comp = w.createPlacedResource(w.root, { kind: 'component', name: 'Engine' }, { x: 100, y: 100 })
    const db = w.root.resourceOf(comp.id)!
    const inner = db.definition!.diagram.addPlacement(w.createPlacedResource(w.root, { kind: 'database', name: 'Inner' }, { x: 0, y: 0 }).resourceId, { x: 150, y: 150 })
    w.root.removePlacement(w.root.placements.find((p) => p.resourceId === inner.resourceId)!.id)
    w.addAnnotation({ kind: 'todo', text: 'fix inner', targetId: inner.resourceId, targetKind: 'resource' })
    w.createPlacedResource(w.root, { kind: 'database', name: 'Outer' }, { x: 500, y: 100 })
  })
  await page.goto('/')
  await node(page, 'Engine').click()
  // A component's Shared section defaults new annotations to Assumption.
  await expect(page.getByLabel('New annotation kind').last()).toHaveValue('assumption')
  await page.getByLabel('New annotation kind').last().locator('xpath=following-sibling::button').click()
  await page.getByLabel('Annotation text').fill('must be fast')
  await page.getByRole('checkbox', { name: 'Done' }).check()

  await page.getByRole('button', { name: 'Annotations', exact: true }).click()
  const panel = page.getByRole('region', { name: 'Annotations' })
  await expect(panel.locator('.annotation-row')).toHaveCount(2)
  await panel.getByLabel('Filter by kind').selectOption('assumption')
  await expect(panel.locator('.annotation-row')).toHaveCount(1)
  await panel.getByLabel('Filter by kind').selectOption('')
  await panel.getByLabel('Filter by status').selectOption('open')
  await expect(panel.locator('.annotation-row')).toHaveCount(1)
  await expect(panel.locator('.annotation-row')).toContainText('fix inner')
  await panel.locator('.annotation-row').click()
  // The target sits inside the component, so the click must open that Level and select it.
  await expect(node(page, 'Inner')).toBeVisible()
  await expect(page.locator('.react-flow__node.selected', { hasText: 'Inner' })).toHaveCount(1)
  await expect(page.getByRole('navigation', { name: 'Diagram path' })).toContainText('Engine')
})

test('clicking the component breadcrumb entry opens its definition editor (7.1)', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'component', name: 'Engine' }, { x: 200, y: 100 })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Open component' }).click()
  await page.getByRole('navigation', { name: 'Diagram path' }).getByRole('button', { name: 'Engine' }).click()
  await expect(page.locator('[role="dialog"]')).toBeVisible()
})

test('Project details shows the schema version (6.1)', async ({ page }) => {
  await page.goto('/')
  await page.locator('.project-controls').getByRole('button').first().click()
  await page.getByRole('menuitem', { name: 'Project details' }).click()
  await expect(page.getByText('Schema version 18')).toBeVisible()
})

test('catalog dialogs sort case-insensitively, unnamed last, and keep order while open (1.1, 1.2)', async ({ page, seed }) => {
  await seed((w) => {
    for (const n of ['banana', '', 'Cherry', 'apple']) w.addType(n)
    for (const n of ['zeta', 'Alpha', '']) w.addException(n)
  })
  await page.goto('/')
  await open(page, 'Catalogs', 'Types')
  const dialog = page.getByRole('dialog', { name: 'Types' })
  const names = () => dialog.locator('input[aria-label$=" name"]').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))
  await expect.poll(names).toEqual(['apple', 'banana', 'boolean', 'Cherry', 'number', 'string', ''])
  await dialog.getByRole('button', { name: 'Add type' }).click()
  await dialog.locator('input[aria-label="Type 8 name"]').fill('aaa')
  await expect.poll(names).toEqual(['apple', 'banana', 'boolean', 'Cherry', 'number', 'string', '', 'aaa'])
  await dialog.getByRole('button', { name: 'Close' }).click()
  await open(page, 'Catalogs', 'Types')
  await expect.poll(names).toEqual(['aaa', 'apple', 'banana', 'boolean', 'Cherry', 'number', 'string', ''])
  await dialog.getByRole('button', { name: 'Close' }).click()

  await open(page, 'Catalogs', 'Exceptions')
  const ex = page.getByRole('dialog', { name: 'Exceptions' })
  await expect
    .poll(() => ex.locator('input[aria-label$=" name"]').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value)))
    .toEqual(['Alpha', 'zeta', ''])
})
