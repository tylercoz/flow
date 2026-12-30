import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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

// A throw-away crate folder on disk; the file input needs real paths.
function crate(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'flow-crate-'))
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  return dir
}

test('a Cargo workspace gets an alert naming the member folders', async ({ page }) => {
  await page.goto('/')
  const dir = crate({ 'Cargo.toml': '[workspace]\nmembers = ["crates/a", "crates/b"]\n' })
  await page.getByLabel('Rust folder', { exact: true }).setInputFiles(dir)
  const alert = page.locator('.ca-workspace')
  await expect(alert).toContainText('Cargo workspace')
  await expect(alert).toContainText('crates/a')
  await expect(alert).toContainText('crates/b')
  await expect(alert).toContainText('Pick one member folder.')
})

test('an empty module says so', async ({ page }) => {
  await page.goto('/')
  const dir = crate({ 'Cargo.toml': '[package]\nname = "e"\n', 'src/lib.rs': 'pub mod empty;\n', 'src/empty.rs': '' })
  await page.getByLabel('Rust folder', { exact: true }).setInputFiles(dir)
  const mod = page.locator('.react-flow__node', { hasText: 'empty' }).first()
  await expect(mod).toBeVisible({ timeout: 30_000 })
  await mod.getByRole('button', { name: 'Open' }).click()
  await expect(page.getByText('No items in this module')).toBeVisible()
})

test('a level over the limit shows a notice and still draws', async ({ page }) => {
  await page.goto('/')
  const fns = Array.from({ length: 200 }, (_, i) => `pub fn f${i}() { f${i + 1}(); }`).join('\n')
  const dir = crate({ 'Cargo.toml': '[package]\nname = "big"\n', 'src/lib.rs': fns })
  await page.getByLabel('Rust folder', { exact: true }).setInputFiles(dir)
  await expect(page.getByText('Level too big (200 nodes)')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 60_000 })
})