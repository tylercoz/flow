import { expect, test } from './fixtures'

const ports = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `in${i}`, typeIds: [] }))

test('a component node shrinks back after ports are removed', async ({ page, seed }) => {
  await seed((w) => {
    const component = w.createPlacedResource(w.root, { kind: 'component', name: 'foo' }, { x: 200, y: 100 })
    w.setPorts(w.root.resourceOf(component.id)!.id, 'inputs', ports(4))
  })
  await page.goto('/')
  const node = page.locator('.react-flow__node').first()
  await expect(node).toBeVisible()
  const tall = (await node.boundingBox())!.height
  for (const i of [3, 2, 1, 0]) await page.getByRole('button', { name: `Remove in${i}` }).click()
  await expect.poll(async () => (await node.boundingBox())!.height).toBeLessThan(tall - 40)
})

test('a resized component keeps its size after a reload', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'component', name: 'foo' }, { x: 200, y: 100 })
  })
  await page.goto('/')
  const node = page.locator('.react-flow__node').first()
  await node.click()
  const before = (await node.boundingBox())!
  const handle = page.locator('.react-flow__resize-control.handle.bottom.right')
  const h = (await handle.boundingBox())!
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2)
  await page.mouse.down()
  await page.mouse.move(h.x + 100, h.y + 80, { steps: 8 })
  await page.mouse.up()
  await expect.poll(async () => (await node.boundingBox())!.width).toBeGreaterThan(before.width + 60)
  const grown = (await node.boundingBox())!
  // Autosave is debounced; wait for it before reloading.
  await page.waitForTimeout(1500)
  await page.reload()
  const reloaded = page.locator('.react-flow__node').first()
  await expect.poll(async () => Math.abs((await reloaded.boundingBox())!.width - grown.width)).toBeLessThan(3)
  await expect.poll(async () => Math.abs((await reloaded.boundingBox())!.height - grown.height)).toBeLessThan(3)
})
