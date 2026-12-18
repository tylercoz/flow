import type { Page } from '@playwright/test'
import { expect, node, pane, test } from './fixtures'
const frame = (page: Page) => page.locator('.react-flow__node-shape', { has: page.locator('.frame-node') })
const centre = async (l: ReturnType<Page['locator']>) => {
  const b = (await l.boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}
async function dragFrom(page: Page, from: { x: number; y: number }, by: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + by.x / 2, from.y + by.y / 2, { steps: 5 })
  await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 5 })
  await page.mouse.up()
}
async function createFrame(page: Page) {
  await pane(page).click({ button: 'right', position: { x: 100, y: 60 } })
  await page.getByRole('menuitem', { name: 'Add shape' }).click()
  await page.getByRole('menuitem', { name: 'Frame' }).click()
  await expect(frame(page)).toHaveCount(1)
}
test('a frame is created from the canvas menu, drawn behind nodes and has no handles', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'database', name: 'orders' }, { x: 150, y: 100 })
  })
  await page.goto('/')
  await createFrame(page)
  await expect(frame(page).locator('.react-flow__handle')).toHaveCount(0)
  const z = (selector: string) => page.locator(selector).first().evaluate((el) => Number(getComputedStyle(el).zIndex) || 0)
  expect(await z('.react-flow__node-shape'), 'frame z-index').toBeLessThan(await z('.react-flow__node-placement'))
  // The database sits over the frame, so a click at its centre must reach the database, not the frame.
  const target = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.react-flow__node')?.className ?? '', [(await centre(node(page, 'orders'))).x, (await centre(node(page, 'orders'))).y])
  expect(target).toContain('react-flow__node-placement')
  // Regression: React Flow raises a selected node, which put a selected frame in front of the nodes it holds.
  await page.keyboard.press('Escape')
  await frame(page).click({ position: { x: 10, y: 190 } })
  await expect(frame(page)).toHaveClass(/selected/)
  expect(await z('.react-flow__node-shape'), 'selected frame z-index').toBeLessThan(await z('.react-flow__node-placement'))
})
test('a node dropped inside a frame moves with it, and stops after being dragged out', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'database', name: 'orders' }, { x: 700, y: 450 })
  })
  await page.goto('/')
  await createFrame(page)
  const db = node(page, 'orders')
  const f = frame(page)
  const fb = (await f.boundingBox())!
  const start = await centre(db)
  // Into the frame, well away from its title.
  await dragFrom(page, start, { x: fb.x + fb.width / 2 - start.x, y: fb.y + fb.height / 2 - start.y })
  const inside = await centre(db)
  expect(inside.x).toBeLessThan(fb.x + fb.width)
  // Dragging the frame by its empty bottom-left corner.
  const frameBefore = await centre(f)
  await dragFrom(page, { x: fb.x + 8, y: fb.y + fb.height - 8 }, { x: 200, y: 100 })
  // Compared with the frame's own travel, since React Flow's drag threshold keeps a few pixels of the pointer path.
  const frameAfter = await centre(f)
  expect(frameAfter.x - frameBefore.x).toBeGreaterThan(150)
  await expect.poll(async () => Math.round((await centre(db)).x - inside.x)).toBe(Math.round(frameAfter.x - frameBefore.x))
  expect(Math.round((await centre(db)).y - inside.y)).toBe(Math.round(frameAfter.y - frameBefore.y))
  // Out: drag the node far outside the moved frame.
  const nowIn = await centre(db)
  await dragFrom(page, nowIn, { x: 300, y: 250 })
  const moved = await centre(f)
  const outside = await centre(db)
  await dragFrom(page, { x: moved.x - 150, y: moved.y + 85 }, { x: 0, y: -40 })
  expect(Math.abs((await centre(db)).x - outside.x), 'a node outside no longer follows').toBeLessThan(2)
  expect(Math.abs((await centre(db)).y - outside.y)).toBeLessThan(2)
})
test('deleting a frame keeps the nodes it held', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'database', name: 'orders' }, { x: 150, y: 100 })
  })
  await page.goto('/')
  await createFrame(page)
  await frame(page).click({ button: 'right', position: { x: 10, y: 150 } })
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  // A confirmation may follow; accept it when it does.
  const confirm = page.getByRole('dialog').getByRole('button', { name: /delete/i })
  if (await confirm.isVisible().catch(() => false)) await confirm.click()
  await expect(frame(page)).toHaveCount(0)
  await expect(node(page, 'orders')).toBeVisible()
})
