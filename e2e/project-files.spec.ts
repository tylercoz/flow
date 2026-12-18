import type { Page } from '@playwright/test'
import { UuidGenerator } from '../src/domain/IdGenerator'
import { Workspace } from '../src/domain/Workspace'
import { expect, node, test } from './fixtures'

declare global {
  interface Window {
    __picks: number
    __files: Record<string, string>
    __cancelNext: boolean
    __writes: number
  }
}

// A stand-in for the OS picker, which a test cannot drive. Cancelling is switched on per pick.
const fakePicker = (page: Page) =>
  page.addInitScript(() => {
    window.__picks = 0
    window.__writes = 0
    window.__files = {}
    window.__cancelNext = false
    ;(window as unknown as { showSaveFilePicker: unknown }).showSaveFilePicker = async (options: { suggestedName: string }) => {
      window.__picks++
      if (window.__cancelNext) throw new DOMException('The user aborted a request.', 'AbortError')
      return {
        createWritable: async () => {
          let text = ''
          return {
            write: async (chunk: string) => void (text += chunk),
            close: async () => {
              window.__writes++
              window.__files[options.suggestedName] = text
            },
          }
        },
      }
    }
  })

const noPicker = (page: Page) => page.addInitScript(() => void delete (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker)

const projectMenu = (page: Page, name: string | RegExp) => page.locator('.project-controls').getByRole('button', { name })
const choose = async (page: Page, item: string) => {
  await page.locator('.project-controls .dropdown > button').click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}
const picks = (page: Page) => page.evaluate(() => window.__picks)
const files = (page: Page) => page.evaluate(() => window.__files)
// The app picks its shortcut from the user agent, and the Desktop Chrome profile reports Windows.
const modifier = 'Control'

const seedOne = (w: Workspace) => {
  w.setProjectName('Demo')
  w.createPlacedResource(w.root, { kind: 'user', name: 'customer' }, { x: 100, y: 100 })
}
// The saved filename for project "Demo".
const FILE = 'demo.flow.json'

test.describe('Save with the file picker', () => {
  test('first Save asks once and writes a schemaVersion 18 snapshot, later Saves overwrite silently', async ({ page, seed }) => {
    await fakePicker(page)
    await seed(seedOne)
    await page.goto('/')
    await choose(page, 'Save')
    await expect.poll(() => picks(page)).toBe(1)
    await expect.poll(async () => Object.keys(await files(page))).toEqual([FILE])
    const first = JSON.parse((await files(page))[FILE])
    expect(first.schemaVersion).toBe(18)
    expect(first.project.name).toBe('Demo')
    expect(JSON.stringify(first.resources)).toContain('customer')

    await page.keyboard.press(`${modifier}+s`)
    await choose(page, 'Save')
    await expect.poll(() => page.evaluate(() => window.__writes)).toBe(3)
    expect(await picks(page)).toBe(1)
  })

  test('Cmd/Ctrl+S saves the first time and marks the project clean', async ({ page, seed }) => {
    await fakePicker(page)
    await seed(seedOne)
    await page.goto('/')
    await page.getByRole('button', { name: 'Redo' }).waitFor()
    await page.locator('.react-flow__pane').click({ button: 'right', position: { x: 600, y: 400 } })
    await page.getByRole('menuitem', { name: 'Add resource' }).click()
    await page.getByRole('menuitem', { name: 'User' }).click()
    await page.getByLabel('New resource name').fill('extra')
    await page.getByRole('button', { name: /^Create/ }).click()
    await expect(page).toHaveTitle(/^• /)
    await page.keyboard.press(`${modifier}+s`)
    await expect.poll(() => picks(page)).toBe(1)
    await expect(page).toHaveTitle(/^Demo - Flow/)
    await expect(projectMenu(page, /^Demo$/)).toBeVisible()
  })

  test('Save As always asks, even after a Save', async ({ page, seed }) => {
    await fakePicker(page)
    await seed(seedOne)
    await page.goto('/')
    await choose(page, 'Save')
    await choose(page, 'Save As')
    await choose(page, 'Save As')
    await expect.poll(() => picks(page)).toBe(3)
  })

  test('cancelling the picker keeps the unsaved marker and posts no error', async ({ page, seed }) => {
    await fakePicker(page)
    await seed(seedOne)
    await page.goto('/')
    await page.locator('.react-flow__pane').click({ button: 'right', position: { x: 600, y: 400 } })
    await page.getByRole('menuitem', { name: 'Add resource' }).click()
    await page.getByRole('menuitem', { name: 'User' }).click()
    await page.getByLabel('New resource name').fill('extra')
    await page.getByRole('button', { name: /^Create/ }).click()
    await expect(page).toHaveTitle(/^• /)
    await page.evaluate(() => (window.__cancelNext = true))
    await choose(page, 'Save')
    await expect.poll(() => picks(page)).toBe(1)
    await expect(page).toHaveTitle(/^• /)
    await expect(projectMenu(page, /^• Demo$/)).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
    expect(await files(page)).toEqual({})
  })

  test('after New the next Save asks again', async ({ page, seed }) => {
    await fakePicker(page)
    await seed(seedOne)
    await page.goto('/')
    await choose(page, 'Save')
    await expect.poll(() => picks(page)).toBe(1)
    await choose(page, 'New')
    await choose(page, 'Save')
    await expect.poll(() => picks(page)).toBe(2)
  })

  test('after Open the next Save asks again', async ({ page, seed }) => {
    await fakePicker(page)
    await seed(seedOne)
    await page.goto('/')
    await choose(page, 'Save')
    await expect.poll(() => picks(page)).toBe(1)
    const chooser = page.waitForEvent('filechooser')
    await choose(page, 'Open')
    await (await chooser).setFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from(sourceProject('Other')) })
    await expect(projectMenu(page, /Other/)).toBeVisible()
    await choose(page, 'Save')
    await expect.poll(() => picks(page)).toBe(2)
  })
})

test('without the File System Access API Save downloads a .json file', async ({ page, seed }) => {
  await noPicker(page)
  await seed(seedOne)
  await page.goto('/')
  const download = page.waitForEvent('download')
  await choose(page, 'Save')
  const file = await download
  expect(file.suggestedFilename()).toBe(FILE)
  const path = await file.path()
  const snapshot = JSON.parse(await (await import('node:fs/promises')).readFile(path, 'utf8'))
  expect(snapshot.schemaVersion).toBe(18)
  expect(snapshot.project.name).toBe('Demo')
  await expect(page).toHaveTitle(/^Demo - Flow/)
})

// A project with two components: "alpha" has a port and a nested user, "beta" is empty.
function sourceProject(name = 'Source'): string {
  const w = Workspace.empty(new UuidGenerator())
  w.setProjectName(name)
  const alpha = w.createPlacedResource(w.root, { kind: 'component', name: 'alpha' }, { x: 0, y: 0 })
  const alphaResource = w.root.resourceOf(alpha.id)!
  w.setPorts(alphaResource.id, 'inputs', [{ name: 'request', typeIds: [] }])
  w.createPlacedResource(alphaResource.definition!.diagram, { kind: 'user', name: 'nested-user' }, { x: 100, y: 100 })
  w.createPlacedResource(w.root, { kind: 'component', name: 'beta' }, { x: 300, y: 0 })
  return JSON.stringify(w.toSnapshot())
}

const importFile = async (page: Page, content: string) => {
  const chooser = page.waitForEvent('filechooser')
  await choose(page, 'Import components…')
  await (await chooser).setFiles({ name: 'source.json', mimeType: 'application/json', buffer: Buffer.from(content) })
}

test.describe('Import components', () => {
  test('lists the file components, imports the chosen ones below existing nodes with their contents, one Undo removes them', async ({ page, seed }) => {
    await fakePicker(page)
    await seed((w) => {
      w.createPlacedResource(w.root, { kind: 'user', name: 'customer' }, { x: 100, y: 100 })
    })
    await page.goto('/')
    await importFile(page, sourceProject('Source'))
    const dialog = page.getByRole('dialog', { name: 'Import components' })
    await expect(dialog).toContainText('Import from Source')
    await expect(dialog.getByRole('checkbox')).toHaveCount(2)
    await expect(dialog.getByRole('button', { name: 'Import', exact: true })).toBeDisabled()
    await dialog.getByRole('checkbox', { name: 'alpha' }).check()
    await dialog.getByRole('button', { name: 'Import', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(node(page, 'alpha')).toBeVisible()
    await expect(node(page, 'beta')).toHaveCount(0)
    const existing = (await node(page, 'customer').boundingBox())!
    const imported = (await node(page, 'alpha').boundingBox())!
    expect(imported.y, 'imported node sits below the existing one').toBeGreaterThanOrEqual(existing.y + existing.height)

    // The requirement is to store the source name; no screen shows it, so read it from the saved file.
    await choose(page, 'Save')
    await expect.poll(async () => Object.keys(await files(page)).length).toBe(1)
    const saved = JSON.parse(Object.values(await files(page))[0])
    expect(saved.resources.filter((r: { importedFrom?: string }) => r.importedFrom === 'Source').map((r: { name: string }) => r.name)).toEqual(['alpha'])
    await node(page, 'alpha').click()
    await page.getByRole('button', { name: 'Open component' }).click()
    await expect(node(page, 'nested-user')).toBeVisible()

  })

  test('one Undo removes the whole import', async ({ page, seed }) => {
    await seed((w) => {
      w.createPlacedResource(w.root, { kind: 'user', name: 'customer' }, { x: 100, y: 100 })
    })
    await page.goto('/')
    await importFile(page, sourceProject())
    const dialog = page.getByRole('dialog', { name: 'Import components' })
    await dialog.getByRole('button', { name: 'Select all' }).click()
    await dialog.getByRole('button', { name: 'Import', exact: true }).click()
    await expect(node(page, 'alpha')).toBeVisible()
    await expect(node(page, 'beta')).toBeVisible()
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(node(page, 'alpha')).toHaveCount(0)
    await expect(node(page, 'beta')).toHaveCount(0)
    await expect(node(page, 'customer')).toBeVisible()
  })

  test('a corrupt file shows the reason and changes nothing', async ({ page, seed }) => {
    await seed((w) => {
      w.createPlacedResource(w.root, { kind: 'user', name: 'customer' }, { x: 100, y: 100 })
    })
    await page.goto('/')
    await importFile(page, '{ this is not json')
    await expect(page.getByRole('alert')).toContainText('Could not import')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('.react-flow__node')).toHaveCount(1)
    await expect(page).not.toHaveTitle(/^•/)
  })

  test('a JSON file that is not a project shows the reason and changes nothing', async ({ page, seed }) => {
    await seed((w) => {
      w.createPlacedResource(w.root, { kind: 'user', name: 'customer' }, { x: 100, y: 100 })
    })
    await page.goto('/')
    await importFile(page, JSON.stringify({ hello: 'world' }))
    await expect(page.getByRole('alert')).toContainText('Could not import')
    await expect(page.locator('.react-flow__node')).toHaveCount(1)
  })

  test('Import is not offered in a read-only view', async ({ page }) => {
    await page.goto('/')
    await page.locator('.project-controls .dropdown > button').click()
    await expect(page.getByRole('menuitem', { name: 'Import components…' })).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'View', exact: true }).click()
    await page.getByRole('checkbox', { name: 'Ports' }).uncheck()
    await page.locator('.project-controls .dropdown > button').click()
    await expect(page.getByRole('menuitem', { name: 'Save', exact: true })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'Import components…' })).toHaveCount(0)
  })
})
