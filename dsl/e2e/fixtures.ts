import { test as base, expect, type Locator, type Page } from '@playwright/test'
import { STARTER } from '../src/app/starter'
export const test = base.extend({
  page: async ({ page }, use) => {
    // An uncaught error in the app fails the test even when the asserted element still renders.
    // A first visit brings main, tests and e2e files. Most tests write one text into main.flow, so they start from main.flow alone; the
    // key is set only when empty, so a reload keeps what the test saved. New project, and tests-view.spec.ts, show all three files.
    await page.addInitScript((text) => {
      localStorage.setItem('flow-mode', 'dsl') // these tests drive the old app; Code mode is the default and has its own spec
      if (localStorage.getItem('flow-dsl.project') === null) localStorage.setItem('flow-dsl.project', JSON.stringify({ files: [{ name: 'main.flow', text }] }))
    }, STARTER)
    const errors: Error[] = []
    page.on('pageerror', (e) => errors.push(e))
    // Import and New ask before replacing text, and a new file's name prompt is answered with the name it suggests.
    page.on('dialog', (d) => void d.accept(d.type() === 'prompt' ? d.defaultValue() : undefined))
    await use(page)
    expect(errors, 'uncaught errors in the page').toEqual([])
  },
})
export { expect }
// A node of the chart by the text it shows.
export const node = (page: Page, text: string): Locator => page.locator('.react-flow__node', { hasText: text })
// Replaces the whole text in one edit, so no empty text is compiled in between. insertText skips Monaco's key handling,
// so auto-closing brackets do not add characters.
export async function setText(page: Page, text: string): Promise<void> {
  // Monaco takes its input through the EditContext API, so there is no textarea to focus; a click on the text does it.
  // One line, not the whole text: Playwright clicks an element's middle, which for a long text is scrolled out of view.
  await page.locator('.monaco-editor .view-line').first().click()
  await expect(page.locator('.monaco-editor.focused')).toHaveCount(1)
  await page.keyboard.press('Control+A')
  await page.keyboard.insertText(text)
}
// The page position of a node's box, once the layout has placed it and its glide to the place has ended.
export async function box(page: Page, text: string) {
  await expect(page.locator('.react-flow__node.unplaced')).toHaveCount(0)
  let last: { x: number; y: number } | null = null
  for (let i = 0; i < 40; i++) {
    const b = await node(page, text).first().boundingBox()
    if (b && last && b.x === last.x && b.y === last.y) return b
    last = b && { x: b.x, y: b.y }
    await page.waitForTimeout(100)
  }
  throw new Error(`the node ${text} never settled`)
}
