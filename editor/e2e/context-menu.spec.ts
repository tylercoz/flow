import type { Page } from '@playwright/test'
import type { Workspace } from '../src/domain/Workspace'
import { expect, node, pane, test } from './fixtures'

const menu = (page: Page) => page.getByRole('menu')
const item = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true })
const rightClick = (page: Page, text: string) => node(page, text).click({ button: 'right' })
// The app picks its shortcut key from the browser's user agent, which Playwright sets to Windows even on a Mac host,
// so 'ControlOrMeta' (resolved from the host) would press the wrong key.
const shortcut = async (page: Page, key: string) => {
  const mac = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.userAgent))
  await page.keyboard.press(`${mac ? 'Meta' : 'Control'}+${key}`)
}
// A straight link has a zero-height box, which Playwright treats as outside the viewport, so aim at its middle.
const rightClickLink = async (page: Page) => {
  const box = (await page.locator('.react-flow__edge-path').first().boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
}

test('right-clicking an artifact shows the Placement actions including Transform', async ({ page, seed }) => {
  await seed((w) => {
    const type = w.addType('Doc')
    w.createPlacedResource(w.root, { kind: 'artifact', name: 'report', typeId: type.id }, { x: 200, y: 150 })
  })
  await page.goto('/')
  await rightClick(page, 'report')
  for (const name of ['Rename', 'Duplicate', 'Copy', 'Delete', 'Find', 'Bring up one level', 'Transform']) {
    await expect(item(page, name)).toBeVisible()
  }
  // Edit is for components, configurations, directories and libraries only.
  await expect(item(page, 'Edit')).toHaveCount(0)
})

test('a component offers Edit and no Transform, and Edit opens its definition dialog', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'component', name: 'foo' }, { x: 200, y: 150 })
  })
  await page.goto('/')
  await rightClick(page, 'foo')
  await expect(item(page, 'Edit')).toBeVisible()
  await expect(item(page, 'Transform')).toHaveCount(0)
  await item(page, 'Edit').click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('right-clicking a link shows Edit label and Delete, and Delete removes it', async ({ page, seed }) => {
  await seed((w) => {
    const a = w.createPlacedResource(w.root, { kind: 'database', name: 'alpha' }, { x: 100, y: 150 })
    const b = w.createPlacedResource(w.root, { kind: 'database', name: 'beta' }, { x: 500, y: 150 })
    w.root.addLink(a.id, b.id, 'right', 'left')
  })
  await page.goto('/')
  await rightClickLink(page)
  await expect(item(page, 'Edit label')).toBeVisible()
  await item(page, 'Delete').click()
  await expect(page.locator('.react-flow__edge')).toHaveCount(0)
})

test('Edit label starts the label editor on the link', async ({ page, seed }) => {
  await seed((w) => {
    const a = w.createPlacedResource(w.root, { kind: 'database', name: 'alpha' }, { x: 100, y: 150 })
    const b = w.createPlacedResource(w.root, { kind: 'database', name: 'beta' }, { x: 500, y: 150 })
    w.root.addLink(a.id, b.id, 'right', 'left')
  })
  await page.goto('/')
  await rightClickLink(page)
  await item(page, 'Edit label').click()
  const editor = page.locator('.link-label textarea, .link-label input')
  await expect(editor).toBeVisible()
  await editor.fill('uses')
  await editor.press('Enter')
  await expect(page.locator('.link-label', { hasText: 'uses' })).toBeVisible()
})

test('right-clicking the canvas shows Add resource, Add shape and a disabled Paste when nothing was copied', async ({ page, seed }) => {
  await seed(() => {})
  await page.goto('/')
  await pane(page).click({ button: 'right', position: { x: 300, y: 300 } })
  await expect(item(page, 'Add resource')).toBeVisible()
  await expect(item(page, 'Add shape')).toBeVisible()
  await expect(item(page, 'Paste')).toBeDisabled()
})

test('Rename starts the inline editor and the new name sticks after a reload', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'database', name: 'old' }, { x: 200, y: 150 })
  })
  await page.goto('/')
  await rightClick(page, 'old')
  await item(page, 'Rename').click()
  const editor = page.locator('.react-flow__node textarea')
  await expect(editor).toBeFocused()
  await editor.fill('fresh')
  await editor.press('Enter')
  await expect(node(page, 'fresh')).toBeVisible()
  await page.reload()
  await expect(node(page, 'fresh')).toBeVisible()
})

test('Duplicate adds a copy of the Placement', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'database', name: 'store' }, { x: 200, y: 150 })
  })
  await page.goto('/')
  await rightClick(page, 'store')
  await item(page, 'Duplicate').click()
  await expect(node(page, 'store')).toHaveCount(2)
})

test('Copy then Paste from the canvas menu pastes at the pointer', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'database', name: 'store' }, { x: 100, y: 100 })
  })
  await page.goto('/')
  await rightClick(page, 'store')
  await item(page, 'Copy').click()
  const box = (await pane(page).boundingBox())!
  const target = { x: box.x + 500, y: box.y + 350 }
  await page.mouse.click(target.x, target.y, { button: 'right' })
  await item(page, 'Paste').click()
  await expect(node(page, 'store')).toHaveCount(2)
  const pasted = (await node(page, 'store').nth(1).boundingBox())!
  // The copy is centred on the pointer.
  expect(Math.abs(pasted.x + pasted.width / 2 - target.x)).toBeLessThan(6)
  expect(Math.abs(pasted.y + pasted.height / 2 - target.y)).toBeLessThan(6)
})

test('Delete removes a simple node without asking', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'database', name: 'store' }, { x: 200, y: 150 })
  })
  await page.goto('/')
  await rightClick(page, 'store')
  await item(page, 'Delete').click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(node(page, 'store')).toHaveCount(0)
})

test('Find shows the placement finder', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'database', name: 'store' }, { x: 200, y: 150 })
  })
  await page.goto('/')
  await rightClick(page, 'store')
  await item(page, 'Find').click()
  await expect(page.getByRole('search', { name: 'Find placements' })).toContainText('1 of 1')
})

test('a read-only view shows no context menu', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'database', name: 'store' }, { x: 200, y: 150 })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Ports' }).uncheck()
  await page.keyboard.press('Escape')
  await rightClick(page, 'store')
  await pane(page).click({ button: 'right', position: { x: 600, y: 400 } })
  await expect(menu(page)).toHaveCount(0)
})

test.describe('Bring up one level', () => {
  const build = (w: Workspace, crossing: boolean) => {
    const comp = w.createPlacedResource(w.root, { kind: 'component', name: 'box' }, { x: 100, y: 100 })
    const inner = w.root.resourceOf(comp.id)!.definition!.diagram
    const a = w.createPlacedResource(inner, { kind: 'database', name: 'inner-a' }, { x: 100, y: 100 })
    const b = w.createPlacedResource(inner, { kind: 'database', name: 'inner-b' }, { x: 100, y: 300 })
    if (crossing) inner.addLink(a.id, b.id, 'bottom', 'top')
  }

  test('moves the selection beside the component and one Undo restores it', async ({ page, seed }) => {
    await seed((w) => build(w, false))
    await page.goto('/')
    await page.getByRole('button', { name: 'Open component' }).click()
    await expect(node(page, 'inner-a')).toBeVisible()
    await rightClick(page, 'inner-a')
    await item(page, 'Bring up one level').click()
    await expect(node(page, 'inner-a')).toHaveCount(0)
    await expect(node(page, 'inner-b')).toBeVisible()
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(node(page, 'inner-a')).toBeVisible()
    await page.getByRole('button', { name: 'Undo' }).isDisabled()
    // The moved node lives on the parent Level, to the right of the component.
    await page.getByRole('button', { name: 'Redo' }).click()
    await page.getByRole('navigation').getByRole('button').first().click()
    const parentNode = node(page, 'inner-a')
    await expect(parentNode).toBeVisible()
    const comp = (await node(page, 'box').boundingBox())!
    expect((await parentNode.boundingBox())!.x).toBeGreaterThan(comp.x + comp.width)
  })

  test('posts the dropped-links notice when a link crossed the boundary', async ({ page, seed }) => {
    await seed((w) => build(w, true))
    await page.goto('/')
    await page.getByRole('button', { name: 'Open component' }).click()
    await rightClick(page, 'inner-a')
    await item(page, 'Bring up one level').click()
    await expect(page.getByRole('alert')).toContainText('1 link crossing the boundary was removed')
  })
})

test('Transform of an artifact into a database lists the dropped fields and applies', async ({ page, seed }) => {
  await seed((w) => {
    const type = w.addType('Doc')
    const p = w.createPlacedResource(w.root, { kind: 'artifact', name: 'report', typeId: type.id }, { x: 200, y: 150 })
    const r = w.root.resourceOf(p.id)!
    r.setFormat('pdf')
    r.setExample('a.pdf')
    r.setNote('keep me')
  })
  await page.goto('/')
  await rightClick(page, 'report')
  await item(page, 'Transform').hover()
  await page.getByRole('menu', { name: 'Transform' }).getByRole('menuitem', { name: 'Database' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('format')
  await expect(dialog).toContainText('example')
  await dialog.getByRole('button', { name: 'Transform' }).click()
  await expect(node(page, 'report')).toBeVisible()
  await expect(node(page, 'report').locator('svg').first()).toBeVisible()
  // One Undo returns the artifact.
  await page.getByRole('button', { name: 'Undo' }).click()
  await rightClick(page, 'report')
  await item(page, 'Transform').hover()
  await expect(page.getByRole('menu', { name: 'Transform' }).getByRole('menuitem', { name: 'Artifact' })).toHaveCount(0)
})

test.describe('Delete confirmation', () => {
  test('deleting a component with contents asks, counting nodes and links, and Cancel keeps it', async ({ page, seed }) => {
    await seed((w) => {
      const comp = w.createPlacedResource(w.root, { kind: 'component', name: 'box' }, { x: 100, y: 100 })
      const inner = w.root.resourceOf(comp.id)!.definition!.diagram
      const a = w.createPlacedResource(inner, { kind: 'database', name: 'a' }, { x: 100, y: 100 })
      const b = w.createPlacedResource(inner, { kind: 'database', name: 'b' }, { x: 100, y: 300 })
      inner.addLink(a.id, b.id, 'bottom', 'top')
    })
    await page.goto('/')
    await rightClick(page, 'box')
    await item(page, 'Delete').click()
    const dialog = page.getByRole('alertdialog')
    await expect(dialog).toContainText('2 nodes and 1 link')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(node(page, 'box')).toBeVisible()
    await rightClick(page, 'box')
    await item(page, 'Delete').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect(node(page, 'box')).toHaveCount(0)
  })

  test('deleting 5 selected nodes asks, 4 does not', async ({ page, seed }) => {
    await seed((w) => {
      for (let i = 0; i < 5; i++) w.createPlacedResource(w.root, { kind: 'database', name: `n${i}` }, { x: 100 + i * 150, y: 150 })
    })
    await page.goto('/')
    await node(page, 'n0').click()
    for (let i = 1; i < 4; i++) await node(page, `n${i}`).click({ modifiers: ['ControlOrMeta'] })
    await page.keyboard.press('Backspace')
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(page.locator('.react-flow__node')).toHaveCount(1)
  })

  test('5 selected nodes ask, state the counts, and Cancel keeps them', async ({ page, seed }) => {
    await seed((w) => {
      for (let i = 0; i < 5; i++) w.createPlacedResource(w.root, { kind: 'database', name: `n${i}` }, { x: 100 + i * 150, y: 150 })
    })
    await page.goto('/')
    await node(page, 'n0').click()
    for (let i = 1; i < 5; i++) await node(page, `n${i}`).click({ modifiers: ['ControlOrMeta'] })
    await page.keyboard.press('Backspace')
    const dialog = page.getByRole('alertdialog')
    await expect(dialog).toContainText('5 nodes and 0 links')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.locator('.react-flow__node')).toHaveCount(5)
  })
})

test('a copied node is pasted with the keyboard after a reload', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'database', name: 'store' }, { x: 200, y: 150 })
  })
  await page.goto('/')
  await node(page, 'store').click()
  await shortcut(page, 'c')
  await page.reload()
  await expect(node(page, 'store')).toHaveCount(1)
  await pane(page).hover({ position: { x: 500, y: 300 } })
  await shortcut(page, 'v')
  await expect(node(page, 'store')).toHaveCount(2)
})
