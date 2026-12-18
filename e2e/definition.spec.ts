import { expect, openEditor, pane, test } from './fixtures'
test('a local variable gets types, nullable and a format that survive closing the dialog', async ({ page, seed }) => {
  await seed((w) => {
    w.addType('A')
    w.addType('B')
    const p = w.createPlacedResource(w.root, { kind: 'component', name: 'foo' }, { x: 200, y: 100 })
    w.resources.get(w.root.resourceOf(p.id)!.id)!.definition!.setLocalVariables([{ name: 'count' }])
  })
  await page.goto('/')
  await openEditor(page, 'foo', 'Definition')
  await page.getByRole('tab', { name: 'Local variables' }).click()
  const picker = page.getByLabel('Local variable 1 type', { exact: true })
  await picker.click()
  await page.getByLabel('Local variable 1 type: A', { exact: true }).check()
  await page.getByLabel('Local variable 1 type: B', { exact: true }).check()
  await page.getByLabel('Local variable 1 type: nullable').check()
  await page.getByLabel('Local variable 1 format').fill('0.00')
  await expect(picker).toHaveText('A | B?')
  await page.getByRole('button', { name: 'Close' }).click()
  await openEditor(page, 'foo', 'Definition')
  await page.getByRole('tab', { name: 'Local variables' }).click()
  await expect(page.getByLabel('Local variable 1 type', { exact: true })).toHaveText('A | B?')
  await expect(page.getByLabel('Local variable 1 format')).toHaveValue('0.00')
})
test('a port Validation text is saved and shown after reopening', async ({ page, seed }) => {
  await seed((w) => {
    const p = w.createPlacedResource(w.root, { kind: 'component', name: 'foo' }, { x: 200, y: 100 })
    w.setPorts(w.root.resourceOf(p.id)!.id, 'inputs', [{ name: 'in', typeIds: [] }])
    w.setPorts(w.root.resourceOf(p.id)!.id, 'outputs', [{ name: 'out', typeIds: [] }])
  })
  await page.goto('/')
  await openEditor(page, 'foo', 'Definition')
  await page.getByRole('tab', { name: 'Inputs' }).click()
  await page.getByLabel('input 1 validation').fill('must be > 0')
  await page.getByRole('tab', { name: 'Outputs' }).click()
  await page.getByLabel('output 1 validation').fill('non-empty')
  await page.getByRole('button', { name: 'Close' }).click()
  await pane(page).click({ position: { x: 50, y: 50 } })
  await openEditor(page, 'foo', 'Definition')
  await page.getByRole('tab', { name: 'Inputs' }).click()
  await expect(page.getByLabel('input 1 validation')).toHaveValue('must be > 0')
  await page.getByRole('tab', { name: 'Outputs' }).click()
  await expect(page.getByLabel('output 1 validation')).toHaveValue('non-empty')
})
test('inside a component, the canvas button opens that component’s definition, and the root has no such button', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'component', name: 'foo' }, { x: 200, y: 100 })
  })
  await page.goto('/')
  const edit = page.getByRole('button', { name: 'Edit definition' })
  await expect(edit).toHaveCount(0)
  await page.getByRole('button', { name: 'Open component' }).click()
  await edit.click()
  await expect(page.getByRole('dialog', { name: 'Edit foo' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Description' })).toBeVisible()
})
// Catalog entries can be created where they are used, without leaving the definition dialog.
for (const { tab, noun, catalog } of [
  { tab: 'Exceptions', noun: 'exception', catalog: 'Exceptions' },
  { tab: 'Log channels', noun: 'log channel', catalog: 'Log Channels' },
  { tab: 'Environment variables', noun: 'environment variable', catalog: 'Environment Variables' },
]) {
  test(`a new ${noun} is created from the definition dialog, listed on the component, and undone in one step`, async ({ page, seed }) => {
    await seed((w) => {
      w.createPlacedResource(w.root, { kind: 'component', name: 'foo' }, { x: 200, y: 100 })
    })
    await page.goto('/')
    await openEditor(page, 'foo', 'Definition')
    await page.getByRole('tab', { name: tab }).click()
    const add = page.getByRole('combobox', { name: tab, exact: true })
    await add.selectOption({ label: `New ${noun}...` })
    const name = page.getByLabel(`New ${noun} name`)
    await name.fill('Fresh')
    await name.press('Enter')
    const panel = page.getByRole('tabpanel')
    await expect(panel.getByText('Fresh', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: `Remove ${noun} 1` })).toBeVisible()

    // Escape on the name field cancels it and leaves the dialog open.
    await add.selectOption({ label: `New ${noun}...` })
    await page.getByLabel(`New ${noun} name`).press('Escape')
    await expect(page.getByRole('dialog', { name: 'Edit foo' })).toBeVisible()
    await expect(add).toBeVisible()

    await page.getByRole('button', { name: 'Close' }).click()
    await page.getByRole('button', { name: 'Catalogs' }).click()
    await page.getByRole('menuitem', { name: catalog }).click()
    await expect(page.getByRole('dialog').getByRole('textbox').first()).toHaveValue('Fresh')
    await page.getByRole('button', { name: 'Close' }).click()

    // Creating and listing is one change, so one Undo removes both.
    await page.getByRole('button', { name: 'Undo' }).click()
    await page.getByRole('button', { name: 'Catalogs' }).click()
    await page.getByRole('menuitem', { name: catalog }).click()
    await expect(page.getByRole('dialog').getByRole('textbox')).toHaveCount(0)
  })
}
