import { expect, test, type Page } from '@playwright/test'
import { createServer, type ViteDevServer } from 'vite'

// The demo page is not in the production build the other specs use, so this spec serves it from its own dev server.
const PORT = 5298
const URL = `http://localhost:${PORT}/src/codechart/demo/index.html`
let server: ViteDevServer
// One worker owns the one server.
test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  server = await createServer({ configFile: 'vite.config.ts', server: { port: PORT, strictPort: true }, logLevel: 'error' })
  await server.listen()
})
test.afterAll(async () => { await server.close() })

const names = (page: Page) => page.locator('.cc-name').allInnerTexts()

async function open(page: Page) {
  await page.goto(URL)
  await expect(page.locator('.react-flow__node').first()).toBeVisible()
}

// A link label must not cover any node box.
async function labelsOnNodes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const r = (el: Element) => el.getBoundingClientRect()
    const nodes = [...document.querySelectorAll('.react-flow__node')]
    return [...document.querySelectorAll('.cc-link-label')].flatMap((l) => nodes.filter((n) => {
      const a = r(l), b = r(n)
      return a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom
    }).map((n) => `${(l as HTMLElement).innerText} on ${(n as HTMLElement).innerText.split('\n').join(' ')}`))
  })
}

test('root level shows the modules and the external node', async ({ page }) => {
  await open(page)
  await expect.poll(() => names(page).then((n) => n.sort())).toEqual(['a', 'b', 'std'])
  expect(await labelsOnNodes(page)).toEqual([])
})

test('clicking a node lists every fact, none where empty', async ({ page }) => {
  await open(page)
  await page.locator('.react-flow__node', { hasText: 'std' }).click()
  const info = page.locator('.cc-info')
  await expect(info).toBeVisible()
  for (const label of ['Kind', 'Name', 'Id', 'File', 'Lines', 'Visibility', 'Test', 'Attrs', 'Doc', 'Params', 'Returns', 'Fields', 'Variants'])
    await expect(info.locator('.cc-row dt', { hasText: new RegExp(`^${label}$`) })).toHaveCount(1)
  // An external node has no file, doc or params: each shows 'none'.
  await expect(info.locator('.cc-row', { hasText: 'Doc' }).locator('dd')).toHaveText('none')
  await expect(info.locator('.cc-row', { hasText: 'Params' }).locator('dd')).toHaveText('none')
})

test('open a container, then Back', async ({ page }) => {
  await open(page)
  await expect(page.locator('.cc-back')).toHaveCount(0)
  await page.locator('[data-node="c::a"] .cc-open').click()
  await expect.poll(() => names(page).then((n) => n.sort())).toEqual(['f', 'g', 'lonely'])
  expect(await labelsOnNodes(page)).toEqual([])
  await page.locator('.cc-back').click()
  await expect.poll(() => names(page).then((n) => n.sort())).toEqual(['a', 'b', 'std'])
})

test('hide private, hide tests and hide approximate links', async ({ page }) => {
  await open(page)
  await page.locator('[data-node="c::a"] .cc-open').click()
  // Tests and approximate links start hidden.
  await expect.poll(() => names(page).then((n) => n.sort())).toEqual(['f', 'g', 'lonely'])
  await expect(page.locator('.cc-approx')).toHaveCount(0)

  await page.getByLabel('Hide tests').uncheck()
  await expect.poll(() => names(page).then((n) => n.sort())).toEqual(['checks_f', 'f', 'g', 'lonely'])
  await page.getByLabel('Hide approximate links').uncheck()
  await expect(page.locator('.cc-approx')).toHaveCount(1)
  await expect(page.locator('.cc-approx')).toHaveCSS('stroke-dasharray', /\d/)
  await expect(page.locator('.cc-edge:not(.cc-approx)').first()).toHaveCSS('stroke-dasharray', 'none')
  expect(await labelsOnNodes(page)).toEqual([])

  await page.getByLabel('Hide private').check()
  await expect.poll(() => names(page).then((n) => n.sort())).toEqual(['checks_f', 'f', 'g'])
  await page.getByLabel('Hide tests').check()
  await expect.poll(() => names(page).then((n) => n.sort())).toEqual(['f', 'g'])
})

test('square corners everywhere', async ({ page }) => {
  await open(page)
  await page.locator('.react-flow__node', { hasText: 'std' }).click()
  const radii = await page.evaluate(() => [...document.querySelectorAll('.cc-root *')]
    .filter((el) => !el.closest('.react-flow__attribution') && !el.matches('.react-flow__handle, .cc-handle'))
    .map((el) => getComputedStyle(el).borderRadius).filter((r) => r !== '0px'))
  expect(radii).toEqual([])
})
test('side panels sit beside the canvas, never over nodes, and the info panel scrolls', async ({ page }) => {
  await open(page)
  const canvas = (await page.locator('.cc-canvas').boundingBox())!
  const side = (await page.locator('.cc-side').boundingBox())!
  expect(canvas.x + canvas.width).toBeLessThanOrEqual(side.x + 1)
  for (const box of await page.locator('.react-flow__node').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right))) expect(box).toBeLessThanOrEqual(side.x + 1)
  await page.locator('.react-flow__node', { hasText: 'std' }).click() // a real pointer click, no force
  await expect(page.locator('.cc-info')).toBeVisible()
  await page.setViewportSize({ width: 1400, height: 300 })
  const s = await page.locator('.cc-side').evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight, overflow: getComputedStyle(el).overflowY }))
  expect(s.overflow).toBe('auto')
  expect(s.scroll).toBeGreaterThan(s.client)
})

test('a collapsed node shows a marker with its child count', async ({ page }) => {
  await open(page)
  await page.locator('.react-flow__node', { hasText: 'a' }).first().click()
  await page.getByRole('button', { name: 'Collapse' }).click()
  await expect(page.locator('.cc-collapsed .cc-fold')).toHaveText(/^\[\+\]\d+$/)
})

test('Code mode parses a crate under the dev server (module worker)', async ({ page }) => {
  const errors: Error[] = []
  page.on('pageerror', (e) => errors.push(e))
  await page.goto(`http://localhost:${PORT}/`)
  await page.getByLabel('Rust folder', { exact: true }).setInputFiles('fixtures/rust/basic')
  await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 60_000 })
  expect(errors).toEqual([])
})
test('Fit all brings every node into the canvas, the minimap stays away while it fits, and the panels can hide', async ({ page }) => {
  await open(page)
  await expect(page.locator('.cc-minimap')).toHaveCount(0)
  await page.getByRole('button', { name: 'Fit all' }).click()
  await expect.poll(() => page.evaluate(() => {
    const c = document.querySelector('.cc-canvas')!.getBoundingClientRect()
    return [...document.querySelectorAll('.react-flow__node')].every((n) => {
      const r = n.getBoundingClientRect()
      return r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1
    })
  })).toBe(true)
  const before = (await page.locator('.cc-canvas').boundingBox())!.width
  await page.getByRole('button', { name: 'Hide panels' }).click()
  await expect(page.locator('.cc-side')).toHaveCount(0)
  expect((await page.locator('.cc-canvas').boundingBox())!.width).toBeGreaterThan(before)
  await page.getByRole('button', { name: 'Show panels' }).click()
  await expect(page.locator('.cc-side')).toBeVisible()
})

test('a narrow canvas starts with the side panels collapsed', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 })
  await open(page)
  await expect(page.locator('.cc-side')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Show panels' })).toBeVisible()
}) 

test('the crate-visible toggle starts off and can be switched on', async ({ page }) => {
  await open(page)
  const box = page.getByLabel('Show crate-visible items')
  await expect(box).not.toBeChecked()
  await box.check()
  await expect(box).toBeChecked()
})
