import { test as base, expect, type Locator, type Page } from '@playwright/test'
import { UuidGenerator } from '../src/domain/IdGenerator'
import { Workspace } from '../src/domain/Workspace'
// Imported, not repeated, so a renamed key breaks the build instead of silently seeding nothing.
import { STORAGE_KEY } from '../src/persistence/LocalStorageRepository'

type Fixtures = {
  // Builds a project with the real domain API and stores it as the saved workspace the app loads on start.
  seed: (build: (workspace: Workspace) => void) => Promise<void>
}

export const test = base.extend<Fixtures>({
  page: async ({ page }, use) => {
    // An uncaught error in the app fails the test even when the asserted element still renders.
    const errors: Error[] = []
    page.on('pageerror', (e) => errors.push(e))
    await use(page)
    expect(errors, 'uncaught errors in the page').toEqual([])
  },
  seed: async ({ page }, use) => {
    await use(async (build) => {
      const workspace = Workspace.empty(new UuidGenerator())
      build(workspace)
      const snapshot = JSON.stringify(workspace.toSnapshot())
      // Init scripts run on every load, so a flag keeps a reload from replacing what the app autosaved.
      await page.addInitScript(
        ([key, value]) => {
          if (sessionStorage.getItem('e2e-seeded')) return
          sessionStorage.setItem('e2e-seeded', '1')
          localStorage.setItem(key, value)
        },
        [STORAGE_KEY, snapshot] as const,
      )
    })
  },
})
export { expect }

// The canvas pane, used for right-clicks and empty-area clicks.
export const pane = (page: Page) => page.locator('.react-flow__pane')

// A placement node by the text it shows.
export const node = (page: Page, text: string) => page.locator('.react-flow__node', { hasText: text })
// Selects a placement and opens the editor behind the Inspector's "Edit" button (Entries or Definition).
export async function openEditor(page: Page, text: string, section: 'Entries' | 'Definition') {
  await node(page, text).click()
  await page.locator('.inspector-fields > div', { has: page.locator('label', { hasText: new RegExp(`^${section}$`) }) }).getByRole('button', { name: 'Edit' }).click()
}
// Presses on the centre of `from`, moves to the centre of `to` and releases, the way a user drags a link or a node.
export async function dragBetween(page: Page, from: Locator, to: Locator) {
  const a = (await from.boundingBox())!
  const b = (await to.boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move((a.x + b.x) / 2 + 5, (a.y + b.y) / 2 + 5, { steps: 5 })
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 })
  await page.mouse.up()
}
