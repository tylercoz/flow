import type { Locator, Page } from '@playwright/test'
import { expect, node, pane, test } from './fixtures'

const GRID = 20

// The node's centre in flow coordinates, read from React Flow's own transform so it does not depend on the viewport.
const flowCentre = (n: Locator) =>
  n.evaluate((el) => {
    const m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec((el as HTMLElement).style.transform)!
    return { x: Number(m[1]) + (el as HTMLElement).offsetWidth / 2, y: Number(m[2]) + (el as HTMLElement).offsetHeight / 2 }
  })
const flowTopLeft = (n: Locator) =>
  n.evaluate((el) => {
    const m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec((el as HTMLElement).style.transform)!
    return { x: Number(m[1]), y: Number(m[2]) }
  })
const centreOf = async (n: Locator) => {
  const b = (await n.boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}
const scaleOf = (page: Page) =>
  page.locator('.react-flow__viewport').evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a)
const snapOn = (page: Page) => page.getByRole('button', { name: 'Snap' }).click()
// Dragging by the centre of a node text avoids the handles on its edges.
const drag = async (page: Page, n: Locator, dx: number, dy: number, opts: { shift?: boolean } = {}) => {
  const c = await centreOf(n)
  await page.mouse.move(c.x, c.y)
  if (opts.shift) await page.keyboard.down('Shift')
  await page.mouse.down()
  await page.mouse.move(c.x + dx / 2, c.y + dy / 2, { steps: 4 })
  await page.mouse.move(c.x + dx, c.y + dy, { steps: 4 })
  return async () => {
    await page.mouse.up()
    if (opts.shift) await page.keyboard.up('Shift')
  }
}

test('zooming out reaches 0.1 and no further', async ({ page, seed }) => {
  await seed((w) => w.root.addShape('box', 'A', { x: 100, y: 100 }))
  await page.goto('/')
  await expect(node(page, 'A')).toBeVisible()
  const p = (await pane(page).boundingBox())!
  await page.mouse.move(p.x + p.width / 2, p.y + p.height / 2)
  await page.keyboard.down('Control')
  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 300)
  await page.keyboard.up('Control')
  await expect.poll(() => scaleOf(page)).toBeLessThan(0.2)
  expect(await scaleOf(page)).toBeCloseTo(0.1, 2)
})

test('a Diamond is larger than a Box and centres its text in the polygon', async ({ page, seed }) => {
  await seed((w) => {
    w.root.addShape('diamond', 'Decide', { x: 100, y: 100 })
    w.root.addShape('box', 'Plain', { x: 500, y: 100 })
  })
  await page.goto('/')
  const diamond = node(page, 'Decide')
  const box = node(page, 'Plain')
  await expect(diamond).toBeVisible()
  const d = (await diamond.boundingBox())!
  const b = (await box.boundingBox())!
  expect(d.width).toBeGreaterThan(b.width)
  expect(d.height).toBeGreaterThan(b.height)
  const text = (await diamond.locator('.placement-name').boundingBox())!
  const polygon = (await diamond.locator('.diamond-shape').boundingBox())!
  expect(text.x + text.width / 2).toBeCloseTo(polygon.x + polygon.width / 2, 0)
  expect(text.y + text.height / 2).toBeCloseTo(polygon.y + polygon.height / 2, 0)
  // The text fits in the diamond's inner rectangle (half the box in each direction).
  expect(text.width).toBeLessThanOrEqual(polygon.width / 2 + 1)
  expect(text.height).toBeLessThanOrEqual(polygon.height / 2 + 1)
})

test('a Box draws no icon', async ({ page, seed }) => {
  await seed((w) => w.root.addShape('box', 'Plain', { x: 100, y: 100 }))
  await page.goto('/')
  await expect(node(page, 'Plain')).toBeVisible()
  await expect(node(page, 'Plain').locator('svg')).toHaveCount(0)
  await expect(node(page, 'Plain').locator('img')).toHaveCount(0)
})

test('the link label editor is drawn above an overlapping node', async ({ page, seed }) => {
  await seed((w) => {
    const a = w.root.addShape('box', 'A', { x: 0, y: 100 })
    const b = w.root.addShape('box', 'B', { x: 600, y: 100 })
    w.root.addLink(a.id, b.id, 'right', 'left')
    // Sits on the link's midpoint, where the label editor opens.
    w.root.addShape('box', 'Cover', { x: 280, y: 60 })
  })
  await page.goto('/')
  await expect(node(page, 'Cover')).toBeVisible()
  const edge = page.locator('.react-flow__edge-interaction').first()
  const mid = await edge.evaluate((el) => {
    const p = el as SVGPathElement
    const r = p.getPointAtLength(p.getTotalLength() / 2)
    const m = p.getScreenCTM()!
    return { x: r.x * m.a + m.e, y: r.y * m.d + m.f }
  })
  await page.mouse.dblclick(mid.x, mid.y)
  const input = page.locator('.link-label textarea, .link-label input')
  await expect(input).toBeVisible()
  const c = await centreOf(input)
  const topmostIsInput = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y)
    return !!el && !!el.closest('.link-label.editing')
  }, c)
  expect(topmostIsInput).toBe(true)
})

test('Snap puts the centre of a dragged node on the grid', async ({ page, seed }) => {
  await seed((w) => {
    w.root.addShape('box', 'A', { x: 101, y: 103 })
    w.root.addShape('diamond', 'D', { x: 500, y: 300 })
  })
  await page.goto('/')
  await snapOn(page)
  for (const [name, dx, dy] of [['A', 133, 77], ['D', -57, 91]] as const) {
    const finish = await drag(page, node(page, name), dx, dy)
    await finish()
    const c = await flowCentre(node(page, name))
    expect(c.x % GRID, `${name} centre x ${c.x}`).toBeCloseTo(0, 5)
    expect(c.y % GRID, `${name} centre y ${c.y}`).toBeCloseTo(0, 5)
  }
})

test('Shift-drag locks the movement to one axis and draws guides to aligned nodes', async ({ page, seed }) => {
  await seed((w) => {
    w.root.addShape('box', 'A', { x: 100, y: 100 })
    w.root.addShape('box', 'Other', { x: 500, y: 300 })
  })
  await page.goto('/')
  const before = await flowTopLeft(node(page, 'A'))
  const s = await scaleOf(page)
  // Mostly horizontal with a small vertical drift: the vertical part must be dropped.
  const finish = await drag(page, node(page, 'A'), 200, 12, { shift: true })
  const after = await flowTopLeft(node(page, 'A'))
  expect(after.y).toBeCloseTo(before.y, 1)
  expect(after.x).toBeGreaterThan(before.x + 100 / s)
  await finish()
  expect((await flowTopLeft(node(page, 'A'))).y).toBeCloseTo(before.y, 1)

  // Moving A along its row to a point whose top edge equals Other's shows a guide while Shift is held.
  const otherTop = (await flowTopLeft(node(page, 'Other'))).y
  const a = await flowTopLeft(node(page, 'A'))
  const finish2 = await drag(page, node(page, 'A'), 0, (otherTop - a.y) * s, { shift: true })
  await expect(page.locator('.drag-guide').first()).toBeAttached()
  await finish2()
  await expect(page.locator('.drag-guide')).toHaveCount(0)
})

test('box-select selects links between boxed nodes and not links to outside nodes', async ({ page, seed }) => {
  await seed((w) => {
    const a = w.root.addShape('box', 'A', { x: 100, y: 100 })
    const b = w.root.addShape('box', 'B', { x: 100, y: 250 })
    const out = w.root.addShape('box', 'Out', { x: 700, y: 100 })
    w.root.addLink(a.id, b.id, 'bottom', 'top')
    w.root.addLink(b.id, out.id, 'right', 'left')
  })
  await page.goto('/')
  await expect(node(page, 'Out')).toBeVisible()
  const a = (await node(page, 'A').boundingBox())!
  const b = (await node(page, 'B').boundingBox())!
  const start = { x: a.x - 40, y: a.y - 40 }
  await page.mouse.move(start.x, start.y)
  await page.keyboard.down('Shift')
  await page.mouse.down()
  await page.mouse.move(a.x + a.width + 60, b.y + b.height + 40, { steps: 8 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(2)
  await expect(page.locator('.react-flow__edge.selected')).toHaveCount(1)
})

test('Align > Left and Distribute move the selected nodes and each is one undo step', async ({ page, seed }) => {
  await seed((w) => {
    w.root.addShape('box', 'A', { x: 100, y: 100 })
    w.root.addShape('box', 'B', { x: 300, y: 250 })
    w.root.addShape('box', 'C', { x: 700, y: 400 })
  })
  await page.goto('/')
  await expect(node(page, 'C')).toBeVisible()
  const positions = async () => ({
    A: await flowTopLeft(node(page, 'A')),
    B: await flowTopLeft(node(page, 'B')),
    C: await flowTopLeft(node(page, 'C')),
  })
  const initial = await positions()
  // The button, not the shortcut: the emulated device reports a non-Mac user agent, so the app expects Ctrl+Z
  // while Playwright's ControlOrMeta sends Meta on a Mac host.
  const undo = () => page.getByRole('button', { name: 'Undo' }).click()
  const selectAll = async () => {
    // A plain click on a node that is already in a multi-selection keeps that selection, so clear it first.
    if (await page.locator('.react-flow__node.selected').count()) await pane(page).click({ position: { x: 900, y: 20 } })
    await node(page, 'A').click()
    await node(page, 'B').click({ modifiers: ['Shift'] })
    await node(page, 'C').click({ modifiers: ['Shift'] })
    await expect(page.locator('.react-flow__node.selected')).toHaveCount(3)
  }
  const menu = async (...path: string[]) => {
    await node(page, 'B').click({ button: 'right' })
    for (const label of path) await page.getByRole('menuitem', { name: label }).click()
  }

  await selectAll()
  await menu('Align', 'Left')
  const aligned = await positions()
  expect(aligned.A.x).toBeCloseTo(initial.A.x, 1)
  expect(aligned.B.x).toBeCloseTo(initial.A.x, 1)
  expect(aligned.C.x).toBeCloseTo(initial.A.x, 1)
  expect(aligned.B.y).toBeCloseTo(initial.B.y, 1)

  await undo()
  await expect.poll(positions).toEqual(initial)

  // Distribute horizontally keeps the outer nodes and equalises the gaps between the three.
  await selectAll()
  await menu('Distribute', 'Horizontally')
  const spread = await positions()
  const width = (await node(page, 'A').evaluate((el) => (el as HTMLElement).offsetWidth))
  expect(spread.A.x).toBeCloseTo(initial.A.x, 1)
  expect(spread.C.x).toBeCloseTo(initial.C.x, 1)
  expect(spread.B.x - (spread.A.x + width)).toBeCloseTo(spread.C.x - (spread.B.x + width), 1)

  await undo()
  await expect.poll(positions).toEqual(initial)
})
