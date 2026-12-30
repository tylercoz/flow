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
  const fns = Array.from({ length: 450 }, (_, i) => `pub fn f${i}() { f${i + 1}(); }`).join('\n')
  const dir = crate({ 'Cargo.toml': '[package]\nname = "big"\n', 'src/lib.rs': fns })
  await page.getByLabel('Rust folder', { exact: true }).setInputFiles(dir)
  await expect(page.getByText('Level too big (450 nodes)')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 60_000 })
})
test('a dense level hides link labels until a link is hovered, then lights it and fades the rest', async ({ page }) => {
  await page.goto('/')
  const fns = Array.from({ length: 50 }, (_, i) => `pub fn f${i}() { ${[1, 2, 3].map((d) => `f${(i + d) % 50}();`).join(' ')} }`).join('\n')
  const dir = crate({ 'Cargo.toml': '[package]\nname = "dense"\n', 'src/lib.rs': fns })
  await page.getByLabel('Rust folder', { exact: true }).setInputFiles(dir)
  await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('.react-flow__edge').first()).toBeAttached()
  expect(await page.locator('.react-flow__edge').count()).toBeGreaterThan(60)
  await expect(page.locator('.cc-link-label')).toHaveCount(0)
  // Point at the middle of the first link's line.
  const at = await page.locator('.react-flow__edge-interaction').first().evaluate((el) => {
    const p = el as unknown as SVGGeometryElement
    const pt = p.getPointAtLength(p.getTotalLength() / 2).matrixTransform(p.getScreenCTM()!)
    return { x: pt.x, y: pt.y }
  })
  await page.mouse.move(at.x, at.y)
  await expect(page.locator('.react-flow__edge.cc-hot')).toHaveCount(1)
  await expect(page.locator('.cc-link-label')).toHaveCount(1)
  expect(await page.locator('.react-flow__node.cc-dim').count()).toBeGreaterThan(40)
})

test('a missing Cargo.toml shows an alert', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Rust folder', { exact: true }).setInputFiles(crate({ 'src/lib.rs': 'pub fn a() {}\n' }))
  await expect(page.getByRole('alert').filter({ hasText: 'No Cargo.toml found' })).toBeVisible({ timeout: 30_000 })
})

test('a 300-node level says how many nodes are outside the view, and Fit all clears the note', async ({ page }) => {
  await page.goto('/')
  const fns = Array.from({ length: 300 }, (_, i) => `pub fn f${i}() { f${(i + 1) % 300}(); }`).join('\n')
  await page.getByLabel('Rust folder', { exact: true }).setInputFiles(crate({ 'Cargo.toml': '[package]\nname = "big"\n', 'src/lib.rs': fns }))
  const note = page.locator('.cc-outside')
  await expect(note).toContainText('more nodes outside the view', { timeout: 60_000 })
  await note.getByRole('button', { name: 'Fit all' }).click()
  await expect(note).toHaveCount(0)
})
