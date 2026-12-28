import { box, expect, node, setText, test } from './fixtures'
const TWO = `user Customer
database Users
diagram Main { Customer -> Users "reads" }`
test.beforeEach(async ({ page }) => {
  await page.goto('/')
})
test('the starter text draws a laid-out chart and no problems', async ({ page }) => {
  await expect(node(page, 'Customer')).toBeVisible()
  await expect(node(page, 'Authentication')).toBeVisible()
  await expect(node(page, 'Users db')).toBeVisible()
  await expect(page.getByText('No problems')).toBeVisible()
  const [customer, auth] = [await box(page, 'Customer'), await box(page, 'Authentication')]
  // Links run from left to right.
  expect(customer.x).toBeLessThan(auth.x)
})
test('typing new text redraws the chart', async ({ page }) => {
  await expect(node(page, 'Authentication')).toBeVisible()
  await setText(page, TWO)
  await expect(node(page, 'Users')).toBeVisible()
  await expect(node(page, 'Authentication')).toHaveCount(0)
  await expect(page.locator('.link-label', { hasText: 'reads' })).toBeVisible()
  const [customer, users] = [await box(page, 'Customer'), await box(page, 'Users')]
  expect(customer.x).toBeLessThan(users.x)
})
test('a mistake shows in the problems list and keeps the last good chart', async ({ page }) => {
  await setText(page, TWO)
  await expect(node(page, 'Users')).toBeVisible()
  await setText(page, TWO + '\nuser {')
  await expect(page.locator('.diagnostics li')).toHaveCount(1)
  await expect(page.locator('.diagnostics li')).toContainText("Expected a name for the user but found '{'")
  await expect(page.locator('.stale-badge')).toBeVisible()
  // The chart still shows the text before the mistake.
  await expect(node(page, 'Customer')).toBeVisible()
  await expect(page.locator('.monaco-editor .squiggly-error').first()).toBeVisible()
  await setText(page, TWO)
  await expect(page.locator('.stale-badge')).toHaveCount(0)
  await expect(page.getByText('No problems')).toBeVisible()
})
test('opening a component shows its level and the breadcrumb leads back', async ({ page }) => {
  await node(page, 'Authentication').dblclick()
  await expect(node(page, 'Verify password')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Diagram path' }).getByRole('button', { name: 'Authentication' })).toBeVisible()
  // Port nodes: inputs on the left, outputs on the right.
  const [input, output] = [await box(page, 'credentials'), await box(page, 'token')]
  expect(input.x).toBeLessThan(output.x)
  await page.getByRole('navigation', { name: 'Diagram path' }).getByRole('button', { name: 'Main', exact: true }).click()
  await expect(node(page, 'Customer')).toBeVisible()
})
test('an edit that removes the open component moves the view to the level that remains', async ({ page }) => {
  await node(page, 'Authentication').dblclick()
  await expect(node(page, 'Verify password')).toBeVisible()
  await setText(page, TWO)
  await expect(node(page, 'Customer')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Diagram path' }).getByRole('button')).toHaveCount(1)
})
test('several diagrams get a tab each', async ({ page }) => {
  await setText(page, `user A\nuser B\ndiagram One { A -> B }\ndiagram Two { use B }`)
  await expect(page.getByRole('tab')).toHaveCount(2)
  await page.getByRole('tab', { name: 'Two' }).click()
  await expect(node(page, 'B')).toBeVisible()
  await expect(node(page, 'A')).toHaveCount(0)
})
test('dragging a node pans the chart and does not move the node within it', async ({ page }) => {
  const [customer, auth] = [await box(page, 'Customer'), await box(page, 'Authentication')]
  await page.mouse.move(customer.x + 20, customer.y + 20)
  await page.mouse.down()
  await page.mouse.move(customer.x + 200, customer.y + 120, { steps: 5 })
  await page.mouse.up()
  const [customer2, auth2] = [await box(page, 'Customer'), await box(page, 'Authentication')]
  // Both nodes moved together, so the distance between them is the same.
  expect(auth2.x - customer2.x).toBeCloseTo(auth.x - customer.x, 0)
  expect(auth2.y - customer2.y).toBeCloseTo(auth.y - customer.y, 0)
})
test('the text survives a reload', async ({ page }) => {
  await setText(page, TWO)
  await expect(node(page, 'Users')).toBeVisible()
  // The text is stored shortly after the last change.
  await page.waitForTimeout(800)
  await page.reload()
  await expect(node(page, 'Users')).toBeVisible()
  await expect(node(page, 'Authentication')).toHaveCount(0)
})
test('export downloads the text and import replaces it', async ({ page }) => {
  await setText(page, TWO)
  await expect(node(page, 'Users')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export' }).click()
  expect((await download).suggestedFilename()).toBe('Untitled project.flow')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import' }).click()
  await (await chooser).setFiles({ name: 'other.flow', mimeType: 'text/plain', buffer: Buffer.from('user Imported\ndiagram Main { use Imported }') })
  await expect(node(page, 'Imported')).toBeVisible()
  await expect(node(page, 'Customer')).toHaveCount(0)
})
test('New project brings back the starter', async ({ page }) => {
  await setText(page, 'user Only\ndiagram Main { use Only }')
  await expect(node(page, 'Only')).toBeVisible()
  await page.getByRole('button', { name: 'New' }).click()
  await expect(node(page, 'Authentication')).toBeVisible()
})
