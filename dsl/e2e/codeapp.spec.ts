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

  // Reload keeps the opened level and the settings.
  await expect(page.locator('.cc-title')).toHaveText('foo')
  // A narrow canvas starts with the side panels closed.
  if (await page.getByRole('button', { name: 'Show panels' }).count()) await page.getByRole('button', { name: 'Show panels' }).click()
  await page.getByLabel('Hide private').check()
  await page.reload()
  await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 30_000 })
  await expect(page.getByLabel('Generated DSL text')).toContainText('crate basic')
  await expect(page.locator('.cc-title')).toHaveText('foo')
  if (await page.getByRole('button', { name: 'Show panels' }).count()) await page.getByRole('button', { name: 'Show panels' }).click()
  await expect(page.getByLabel('Hide private')).toBeChecked()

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

test('a folder of crates with no Cargo.toml of its own lists the crates to pick', async ({ page }) => {
  await page.goto('/')
  const lib = (name: string) => ({ [`${name}/Cargo.toml`]: `[package]\nname = "${name}"\n`, [`${name}/src/lib.rs`]: 'pub fn a() {}\n' })
  await page.getByLabel('Rust folder', { exact: true }).setInputFiles(crate({ ...lib('cli'), ...lib('core') }))
  const alert = page.locator('.ca-workspace')
  await expect(alert).toContainText('This folder holds 2 crates: pick one', { timeout: 30_000 })
  await expect(alert).toContainText('cli')
  await expect(alert).toContainText('core')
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
  // The first fit can land after the first draw: wait until the view stops moving.
  const view = () => page.locator('.react-flow__viewport').getAttribute('style')
  await expect.poll(async () => { const a = await view(); await page.waitForTimeout(200); return a === (await view()) }).toBe(true)
  // Point at the middle of a link's line, the first whose middle is not under a node or another link.
  const at = await page.evaluate(() => {
    // Longest first: a short link between two stacked nodes is hard to hit.
    const all = [...document.querySelectorAll('.react-flow__edge-interaction')].sort((a, b) => (b as SVGGeometryElement).getTotalLength() - (a as SVGGeometryElement).getTotalLength())
    for (const el of all) {
      const p = el as unknown as SVGGeometryElement
      const pt = p.getPointAtLength(p.getTotalLength() / 2).matrixTransform(p.getScreenCTM()!)
      if (document.elementFromPoint(pt.x, pt.y) === el) return { x: pt.x, y: pt.y }
    }
    throw new Error('no link middle is free')
  })
  // The chart ignores the pointer until it moves over the canvas (it may rest on a node the new level drew under it),
  // so the pointer goes onto the link, off it and back.
  await page.mouse.move(at.x, at.y, { steps: 5 })
  await page.mouse.move(at.x + 30, at.y + 30)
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
  // Long names: the packed layout fits 300 short-named nodes on screen; these still need more than the canvas.
  const name = (i: number) => `a_function_with_a_rather_long_name_number_${i}`
  const fns = Array.from({ length: 300 }, (_, i) => `pub fn ${name(i)}() { ${name((i + 1) % 300)}(); }`).join('\n')
  await page.getByLabel('Rust folder', { exact: true }).setInputFiles(crate({ 'Cargo.toml': '[package]\nname = "big"\n', 'src/lib.rs': fns }))
  const note = page.locator('.cc-outside')
  await expect(note).toContainText('more nodes outside the view', { timeout: 60_000 })
  await note.getByRole('button', { name: 'Fit all' }).click()
  await expect(note).toHaveCount(0)
})

// A crate with one name-only call that the compiler contradicts (`other` calls B::go, not A::go).
const CF_SRC = 'pub struct A;\nimpl A { pub fn go(&self) {} }\npub struct B;\nimpl B { pub fn go(&self) {} }\npub fn run(a: &A) {\n    a.go();\n}\npub fn other(x: &Missing) {\n    x.go();\n}\n'
const cfCrate = () => crate({ 'Cargo.toml': '[package]\nname = "cf"\nversion = "0.1.0"\n', 'src/lib.rs': CF_SRC })

test('compiler facts make a link proven, survive a reload, and can be removed', async ({ page }) => {
  const errors: Error[] = []
  page.on('pageerror', (e) => errors.push(e))
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Load compiler facts' })).toHaveCount(0)
  await page.getByLabel('Rust folder', { exact: true }).setInputFiles(cfCrate())
  const text = page.getByLabel('Generated DSL text')
  await expect(text).toContainText('approximate', { timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Remove compiler facts' })).toHaveCount(0)

  // A file for another crate is refused and changes nothing.
  await page.getByLabel('Compiler facts file').setInputFiles('src/compilerfacts/testdata/wrong-crate.flowfacts.json')
  await expect(page.getByRole('alert')).toContainText('not cf')
  await expect(text).toContainText('approximate')

  await page.getByLabel('Compiler facts file').setInputFiles('src/compilerfacts/testdata/cf.flowfacts.json')
  const status = page.getByRole('status', { name: 'Compiler facts' })
  await expect(status).toHaveText('Compiler facts: 1 proven added, 1 approximate dropped, 1 unknown')
  await expect(text).not.toContainText('approximate')
  await expect(text).toContainText('calls proven')

  await page.reload()
  await expect(page.getByRole('status', { name: 'Compiler facts' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByLabel('Generated DSL text')).not.toContainText('approximate')

  await page.getByRole('button', { name: 'Remove compiler facts' }).click()
  await expect(page.getByRole('status', { name: 'Compiler facts' })).toHaveCount(0)
  await expect(page.getByLabel('Generated DSL text')).toContainText('approximate')
  expect(errors).toEqual([])
})