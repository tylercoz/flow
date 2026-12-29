import { expect, node, test, dragBetween } from './fixtures'
import type { Workspace } from '../src/domain/Workspace'
// Ids are captured while seeding so the test can find the handles the app draws for them.
const ids = { exception: '', log: '', component: '' }
function build(w: Workspace) {
  const component = w.createPlacedResource(w.root, { kind: 'component', name: 'foo' }, { x: 100, y: 100 })
  w.createPlacedResource(w.root, { kind: 'database', name: 'errors' }, { x: 600, y: 120 })
  const resource = w.root.resourceOf(component.id)!
  const exception = w.addException('Timeout')
  const log = w.addLogChannel('audit')
  resource.definition!.setExceptions([exception.id])
  resource.definition!.setLogs([log.id])
  Object.assign(ids, { exception: exception.id, log: log.id, component: component.id })
}
const handle = (page: import('@playwright/test').Page, id: string) => page.locator(`.react-flow__handle[data-handleid="${id}"]`)
test('exceptions and log channels are distinct output rows with source handles', async ({ page, seed }) => {
  await seed(build)
  await page.goto('/')
  const rows = node(page, 'foo').locator('.channel-ports li')
  await expect(rows).toHaveCount(2)
  const exception = rows.filter({ hasText: 'Timeout' })
  const log = rows.filter({ hasText: 'audit' })
  await expect(exception).toHaveClass(/port-exception/)
  await expect(log).toHaveClass(/port-log/)
  const colour = (l: import('@playwright/test').Locator) => l.evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(await colour(exception)).not.toBe(await colour(log))
  for (const id of [ids.exception, ids.log]) {
    const h = handle(page, id)
    await expect(h).toHaveCount(1)
    await expect(h).toHaveClass(/source/)
  }
})
test('a link is drawn by dragging from an exception handle to a database', async ({ page, seed }) => {
  await seed(build)
  await page.goto('/')
  // The bundled font resizes the component's node when it loads, which moves the handle. A drag aimed at the handle's
  // old position grabs the node instead and moves it, so the drag waits for the font.
  await expect(node(page, 'errors')).toBeVisible()
  await expect(handle(page, ids.exception)).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  // A user drops on a handle: React Flow only snaps to one within about 20px, so the node's centre is too far.
  await dragBetween(page, handle(page, ids.exception), node(page, 'errors').locator('.react-flow__handle[data-handleid="left"]').first())
  await expect(page.locator('.react-flow__edge')).toHaveCount(1)
})
test('inside the component the exception port node can be shown and accepts a link', async ({ page, seed }) => {
  await seed((w) => {
    build(w)
    const inner = w.root.resourceOf(ids.component)!.definition!.diagram
    w.createPlacedResource(inner, { kind: 'database', name: 'inner-db' }, { x: 500, y: 100 })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Open component' }).click()
  await page.getByRole('button', { name: 'Ports' }).click()
  await page.getByRole('checkbox', { name: 'Show Timeout' }).check()
  // The open list can cover the database, so it is closed first, as a user would.
  await page.keyboard.press('Escape')
  const port = page.locator('.react-flow__node-port', { hasText: 'Timeout' })
  await expect(port).toBeVisible()
  // The port node ends links, so the drag starts at the database and finishes on the exception node.
  await dragBetween(page, node(page, 'inner-db').locator('.react-flow__handle.source').first(), port)
  await expect(page.locator('.react-flow__edge')).toHaveCount(1)
})
test('a log channel port node accepts a link the same way', async ({ page, seed }) => {
  await seed((w) => {
    build(w)
    const inner = w.root.resourceOf(ids.component)!.definition!.diagram
    w.createPlacedResource(inner, { kind: 'database', name: 'inner-db' }, { x: 500, y: 100 })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Open component' }).click()
  await page.getByRole('button', { name: 'Ports' }).click()
  await page.getByRole('checkbox', { name: 'Show audit' }).check()
  await page.keyboard.press('Escape')
  const port = page.locator('.react-flow__node-port', { hasText: 'audit' })
  await expect(port).toBeVisible()
  await dragBetween(page, node(page, 'inner-db').locator('.react-flow__handle.source').first(), port)
  await expect(page.locator('.react-flow__edge')).toHaveCount(1)
})
