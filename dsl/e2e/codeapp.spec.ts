import { expect, test } from '@playwright/test'

test('opens a crate folder, shows chart and text, and restores after reload', async ({ page }) => {
  const errors: Error[] = []
  page.on('pageerror', (e) => errors.push(e))
  await page.goto('/')
  await expect(page.getByText('Open a Rust folder')).toBeVisible()
  await page.getByLabel('Rust folder', { exact: true }).setInputFiles('fixtures/rust/basic')
  await expect(page.locator('.react-flow__node', { hasText: 'foo' }).first()).toBeVisible({ timeout: 30_000 })
  // The chart needs room: at 1400 px it gets at least 60% of the window.
  expect((await page.locator('.cc-canvas').boundingBox())!.width).toBeGreaterThanOrEqual(840)
  const text = page.getByLabel('Generated DSL text')
  await expect(text).toContainText('crate basic')
  await page.locator('.react-flow__node', { hasText: 'foo' }).first().getByRole('button', { name: 'Open' }).click()
  await expect(text).toContainText('module foo')
  await expect(page.getByRole('region', { name: 'Problems' })).toBeVisible()

  await page.reload()
  await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 30_000 })
  await expect(page.getByLabel('Generated DSL text')).toContainText('crate basic')

  await page.getByRole('button', { name: 'New project' }).click()
  await expect(page.getByText('Open a Rust folder')).toBeVisible()
  expect(errors).toEqual([])
})
