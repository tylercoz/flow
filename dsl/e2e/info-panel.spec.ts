import { expect, node, setText, test } from './fixtures'

const TEXT = `type Country enum { NL, US }
type Address struct { street: string, country: Country }
artifact Home : Address
component Auth {
  in login : string optional validate "non-empty"
  out token : string
  inside {
    box Check "Verify password"
    self.login -> Check
    Check -> self.token
  }
}
diagram Main {
  use Home
  use Auth
}`

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await setText(page, TEXT)
  await expect(page.getByText('No problems')).toBeVisible()
})

const panel = (page: import('@playwright/test').Page) => page.getByRole('complementary', { name: 'Resource information' })

test('an artifact with a struct type lists the type in full and marks the empty fields none', async ({ page }) => {
  await node(page, 'Home').click()
  await expect(panel(page).getByRole('heading', { name: 'Home' })).toBeVisible()
  await expect(panel(page)).toContainText('Address')
  await expect(panel(page)).toContainText('street : string')
  await expect(panel(page)).toContainText('country : Country')
  await expect(panel(page).locator('.info-field', { hasText: 'Format' }).getByText('none')).toBeVisible()
})

test('a box and a port node inside an opened component open the panel too', async ({ page }) => {
  await node(page, 'Auth').dblclick()
  await node(page, 'Verify password').click()
  await expect(panel(page).getByRole('heading', { name: 'Verify password' })).toBeVisible()
  await expect(panel(page)).toContainText('Box')
  await expect(panel(page).locator('.info-field', { hasText: 'Annotations' }).getByText('none')).toBeVisible()

  await node(page, 'login').click()
  await expect(panel(page).getByRole('heading', { name: 'login' })).toBeVisible()
  await expect(panel(page)).toContainText('Input port')
  await expect(panel(page)).toContainText('Optional: yes')
  await expect(panel(page)).toContainText('Multiple: no')
  await expect(panel(page)).toContainText('Validation: non-empty')

  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
  await expect(panel(page)).toHaveCount(0)
})
