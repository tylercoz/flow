import { expect, node, setText, test } from './fixtures'

const TEXT = `type Role enum { admin, member }
type User struct { name: string, role: Role }
exception NotFound
component Auth {
  in who : User
  out role : Role
  throws NotFound
}
diagram Main {
  use Auth
}`

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await setText(page, TEXT)
  await expect(page.getByText('No problems')).toBeVisible()
})

const panel = (page: import('@playwright/test').Page) => page.getByRole('complementary', { name: 'Types and exceptions' })

test('the Types panel lists enum values, struct fields and exceptions with their note', async ({ page }) => {
  await page.getByRole('button', { name: 'Types', exact: true }).click()
  const role = panel(page).locator('.catalog-entry', { hasText: 'Role (enum)' })
  await expect(role).toContainText('admin')
  await expect(role).toContainText('member')
  await expect(role).toContainText('output role of Auth')
  const user = panel(page).locator('.catalog-entry', { hasText: 'User (struct)' })
  await expect(user).toContainText('name : string')
  await expect(user).toContainText('role : Role')
  const notFound = panel(page).locator('.catalog-entry', { hasText: 'NotFound' })
  await expect(notFound).toContainText('Note: none')
  await expect(notFound).toContainText('Auth')

  await panel(page).getByRole('searchbox').fill('member')
  await expect(panel(page).locator('.catalog-entry')).toHaveCount(1)
})

test('a note written on an exception shows in the Types panel', async ({ page }) => {
  await setText(page, TEXT.replace('exception NotFound', 'exception NotFound note "No such row"'))
  await expect(page.getByText('No problems')).toBeVisible()
  await page.getByRole('button', { name: 'Types', exact: true }).click()
  await expect(panel(page).locator('.catalog-entry', { hasText: 'NotFound' })).toContainText('Note: No such row')
})

test('a type name in the info panel opens the Types panel at that entry, and only one panel shows', async ({ page }) => {
  await node(page, 'Auth').click()
  const info = page.getByRole('complementary', { name: 'Resource information' })
  await info.getByRole('button', { name: 'NotFound' }).click()
  await expect(panel(page)).toBeVisible()
  await expect(info).toHaveCount(0)
})
