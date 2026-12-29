import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'

const openProjectDialog = async (page: Page) => {
  await page.locator('.project-controls').getByRole('button').first().click()
  await page.getByRole('menuitem', { name: 'Project details' }).click()
}

test('a context menu opened at the bottom edge is moved back inside the window', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'component', name: 'foo' }, { x: 200, y: 150 })
  })
  await page.goto('/')
  const { width, height } = page.viewportSize()!
  // The menu is measured when it opens, and the bundled font changes its height if it loads afterwards.
  await page.evaluate(() => document.fonts.ready)
  // Near the pane's bottom-right corner: the 300px sidebar is to the right of it and the footer below.
  await page.mouse.click(width - 330, height - 70, { button: 'right' })
  const box = (await page.getByRole('menu').first().boundingBox())!
  expect(box.y + box.height).toBeLessThanOrEqual(height)
  expect(box.x + box.width).toBeLessThanOrEqual(width)
  // The submenu opens beside its item and is also kept inside the window.
  await page.getByRole('menuitem', { name: /Add shape/ }).hover()
  const sub = (await page.getByRole('menu', { name: 'Add shape' }).boundingBox())!
  expect(sub.x).toBeGreaterThanOrEqual(0)
  expect(sub.y + sub.height).toBeLessThanOrEqual(height)
  expect(sub.x + sub.width).toBeLessThanOrEqual(width)
})

test('a narrow window wraps the header instead of scrolling the page sideways', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 500 })
  await page.goto('/')
  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }))
  expect(scroll).toBe(client)
})

test('a dialog takes focus, keeps Tab inside and gives focus back when it closes', async ({ page }) => {
  await page.goto('/')
  await openProjectDialog(page)
  const dialog = page.getByRole('dialog', { name: 'Project' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('textbox').first()).toBeFocused()
  // More Tab presses than the dialog has fields: focus must wrap, never reach the page behind.
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab')
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true)
  }
  await page.keyboard.press('Shift+Tab')
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.project-controls').getByRole('button').first()).toBeFocused()
})

test('arrow keys move through a dropdown menu, Escape closes it and returns focus to its button', async ({ page }) => {
  await page.goto('/')
  const toggle = page.locator('.project-controls').getByRole('button').first()
  await toggle.click()
  const items = page.getByRole('menu').getByRole('menuitem')
  await expect(items.first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(items.nth(1)).toBeFocused()
  await page.keyboard.press('End')
  await expect(items.last()).toBeFocused()
  // Past the last item it wraps to the first.
  await page.keyboard.press('ArrowDown')
  await expect(items.first()).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(items.last()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(toggle).toBeFocused()
})

test('a context menu takes focus, and Right and Left open and leave a submenu', async ({ page, seed }) => {
  await seed((w) => {
    w.createPlacedResource(w.root, { kind: 'component', name: 'foo' }, { x: 200, y: 150 })
  })
  await page.goto('/')
  await page.mouse.click(300, 600, { button: 'right' })
  const menu = page.getByRole('menu').first()
  await expect(menu.getByRole('menuitem').first()).toBeFocused()
  const shape = menu.getByRole('menuitem', { name: /Add shape/ })
  await shape.focus()
  await page.keyboard.press('ArrowRight')
  const sub = page.getByRole('menu', { name: 'Add shape' })
  await expect(sub.getByRole('menuitem').first()).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(shape).toBeFocused()
})
