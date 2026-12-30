import { expect, node, setText, test } from './fixtures'

const MANY = Array.from({ length: 12 }, (_, i) => `"case ${i + 1}"`).join(', ')
// One line per declaration: Monaco indents a pasted text line by line, which adds a stray closing brace to a nested block.
const TEXT = [
  `component Parser { in text : string out ast : string tests "src/Parser.test.ts" { ${MANY} } tests "src/Printer.test.ts" { "prints the tree" note "Round trip" } }`,
  'component Printer { in ast : string out text : string }',
  'user Reader',
  'user Bystander',
  'diagram Main { Reader -> Parser.text use Bystander use Printer }',
  'diagram "Reader sees the tree" e2e file "e2e/read.spec.ts" { Reader -> Parser.text "types text" Parser.ast -> Reader "tree appears" }',
].join('\n')

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await setText(page, TEXT)
  await expect(page.getByText('No problems', { exact: true })).toBeVisible()
})

const panel = (page: import('@playwright/test').Page) => page.getByRole('complementary', { name: 'Resource information' })

test('the info panel lists a component\'s tests by file, collapsed until opened, with a cap', async ({ page }) => {
  await node(page, 'Parser').click()
  const tests = panel(page).locator('.info-tests')
  await expect(tests.locator('summary').first()).toHaveText('Tests (13)')
  await expect(tests.getByText('case 1', { exact: true })).toBeHidden()
  await tests.locator('summary').first().click()
  await tests.getByText('src/Parser.test.ts (12)').click()
  await expect(tests.getByText('case 10', { exact: true })).toBeVisible()
  await expect(tests.getByText('case 11', { exact: true })).toBeHidden()
  await tests.getByRole('button', { name: 'Show 2 more' }).click()
  await expect(tests.getByText('case 12', { exact: true })).toBeVisible()
  await tests.getByText('src/Printer.test.ts (1)').click()
  await expect(tests.getByText('prints the tree')).toBeVisible()
  await expect(tests.getByText('Round trip')).toBeVisible()
})

test('a resource with no tests shows no Tests section', async ({ page }) => {
  await node(page, 'Bystander').click()
  await expect(panel(page).getByRole('heading', { name: 'Bystander' })).toBeVisible()
  await expect(panel(page).locator('.info-tests')).toHaveCount(0)
})

test('the Tests group opens an e2e diagram that shows only its resources, with numbered links', async ({ page }) => {
  // The e2e diagram has no tab in the main strip.
  await expect(page.getByRole('tablist', { name: 'Diagrams' }).getByRole('tab')).toHaveText(['Main'])
  await page.locator('.e2e-group summary').click()
  await expect(page.getByRole('group', { name: 'e2e/read.spec.ts' })).toBeVisible()
  await page.getByRole('button', { name: 'Reader sees the tree' }).click()
  await expect(node(page, 'Reader')).toBeVisible()
  await expect(node(page, 'Parser')).toBeVisible()
  await expect(node(page, 'Bystander')).toHaveCount(0)
  await expect(node(page, 'Printer')).toHaveCount(0)
  await expect(page.locator('.link-label')).toHaveText(['1. types text', '2. tree appears'])
  await page.screenshot({ path: `${process.env.KIROCREW_SCRATCH ?? 'e2e-results'}/tests-view-e2e-diagram.png` })
})
test('New project brings the sample tests and the sample e2e view of the starter', async ({ page }) => {
  await page.getByRole('button', { name: 'New project' }).click()
  await expect(page.getByRole('tablist', { name: 'Files' }).getByRole('tab')).toHaveText(['main.flow', 'tests.flow', 'e2e.flow'])
  await expect(page.getByText('No problems', { exact: true })).toBeVisible()
  await page.locator('.e2e-group summary').click()
  await page.getByRole('button', { name: 'typing new text redraws the chart' }).click()
  await expect(page.locator('.link-label')).toHaveText(['1. types DSL text', '2. text changed', '3. chart redraws'])
})
