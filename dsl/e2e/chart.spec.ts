import type { Page } from '@playwright/test'
import { box, expect, node, setText, test } from './fixtures'
const files = (page: Page) => page.getByRole('tablist', { name: 'Files' })
const TWO = `user Customer
database Users
diagram Main { Customer -> Users "reads" }`
test.beforeEach(async ({ page }) => {
  await page.goto('/')
})
test('the starter text draws a laid-out chart and no problems', async ({ page }) => {
  await expect(node(page, 'Developer')).toBeVisible()
  await expect(node(page, 'Canvas editor')).toBeVisible()
  await expect(node(page, 'localStorage')).toBeVisible()
  await expect(page.getByText('No problems')).toBeVisible()
  const [developer, editor] = [await box(page, 'Developer'), await box(page, 'Canvas editor')]
  // Links run from left to right.
  expect(developer.x).toBeLessThan(editor.x)
})
test('typing new text redraws the chart', async ({ page }) => {
  await expect(node(page, 'Canvas editor')).toBeVisible()
  await setText(page, TWO)
  await expect(node(page, 'Users')).toBeVisible()
  await expect(node(page, 'Canvas editor')).toHaveCount(0)
  await expect(page.locator('.link-label', { hasText: 'reads' })).toBeVisible()
  const [customer, users] = [await box(page, 'Customer'), await box(page, 'Users')]
  expect(customer.x).toBeLessThan(users.x)
})
test('a chart with one back link keeps the text order from left to right', async ({ page }) => {
  const names = ['Reader', 'Parser', 'Binder', 'Store', 'Ui']
  await setText(
    page,
    `${names.map((n) => `component ${n}`).join('\n')}\ndiagram Main {\nReader -> Parser "text"\nParser -> Binder\nBinder -> Store\nStore -> Ui "done"\nBinder -> Ui "problems"\nUi -> Reader "next"\n}`,
  )
  await expect(page.getByText('No problems')).toBeVisible()
  const xs: number[] = []
  for (const name of names) xs.push((await box(page, name)).x)
  expect(xs).toEqual([...xs].sort((a, b) => a - b))
  expect(new Set(xs).size).toBe(names.length)
})
test('a back link loops under its nodes', async ({ page }) => {
  await setText(page, `component A\ncomponent B\ndiagram Main {\nA -> B\nB -> A "back"\n}`)
  await expect(page.getByText('No problems')).toBeVisible()
  const [a, b] = [await box(page, 'A'), await box(page, 'B')]
  const nodesBottom = Math.max(a.y + a.height, b.y + b.height)
  await expect(page.locator('.react-flow__edge')).toHaveCount(2)
  const bottoms: number[] = []
  for (const path of await page.locator('.react-flow__edge-path').all()) {
    const p = await path.boundingBox()
    bottoms.push(p!.y + p!.height)
  }
  // The forward link stays between the nodes; the back link drops below both.
  expect(Math.max(...bottoms)).toBeGreaterThan(nodesBottom + 25)
})
test('a mistake shows in the problems list and keeps the last good chart', async ({ page }) => {
  await setText(page, TWO)
  await expect(node(page, 'Users')).toBeVisible()
  await setText(page, TWO + '\nuser {')
  await expect(page.locator('.diagnostics li')).toHaveCount(1)
  await expect(page.locator('.diagnostics li')).toContainText("Expected a name for the user but found '{'")
  await expect(page.locator('.stale-badge')).toBeVisible()
  // The chart still shows the text before the mistake.
  await expect(node(page, 'Customer')).toBeVisible()
  await expect(page.locator('.monaco-editor .squiggly-error').first()).toBeVisible()
  await setText(page, TWO)
  await expect(page.locator('.stale-badge')).toHaveCount(0)
  await expect(page.getByText('No problems')).toBeVisible()
})
test('opening a component shows its level and the breadcrumb leads back', async ({ page }) => {
  await node(page, 'Canvas editor').dblclick()
  await expect(node(page, 'React view')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Diagram path' }).getByRole('button', { name: 'Canvas editor' })).toBeVisible()
  // Port nodes: inputs on the left, outputs on the right.
  const [input, output] = [await box(page, 'edits'), await box(page, 'snapshot')]
  expect(input.x).toBeLessThan(output.x)
  await page.getByRole('navigation', { name: 'Diagram path' }).getByRole('button', { name: 'Main', exact: true }).click()
  await expect(node(page, 'Developer')).toBeVisible()
})
test('only a component with contents shows the open button', async ({ page }) => {
  await setText(
    page,
    `user Inner\ncomponent Empty { in x }\ncomponent Full { inside {\nuse Inner\n} }\ncomponent Boxed { inside {\nbox Step "Step"\n} }\ndiagram Main {\nuse Empty\nuse Full\nuse Boxed\n}`,
  )
  await expect(page.getByText('No problems')).toBeVisible()
  await expect(node(page, 'Full')).toBeVisible()
  await expect(node(page, 'Empty')).toBeVisible()
  await expect(node(page, 'Full').getByRole('button', { name: 'Open component' })).toHaveCount(1)
  await expect(node(page, 'Boxed').getByRole('button', { name: 'Open component' })).toHaveCount(1)
  await expect(node(page, 'Empty').getByRole('button', { name: 'Open component' })).toHaveCount(0)
})
test('an edit that removes the open component moves the view to the level that remains', async ({ page }) => {
  await node(page, 'Canvas editor').dblclick()
  await expect(node(page, 'React view')).toBeVisible()
  await setText(page, TWO)
  await expect(node(page, 'Customer')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Diagram path' }).getByRole('button')).toHaveCount(1)
})
test('several diagrams get a tab each', async ({ page }) => {
  await setText(page, `user A\nuser B\ndiagram One { A -> B }\ndiagram Two { use B }`)
  const diagrams = page.getByRole('tablist', { name: 'Diagrams' })
  await expect(diagrams.getByRole('tab')).toHaveCount(2)
  await diagrams.getByRole('tab', { name: 'Two' }).click()
  await expect(node(page, 'B')).toBeVisible()
  await expect(node(page, 'A')).toHaveCount(0)
})
test('dragging a node pans the chart and does not move the node within it', async ({ page }) => {
  const [developer, editor] = [await box(page, 'Developer'), await box(page, 'Canvas editor')]
  await page.mouse.move(developer.x + 20, developer.y + 20)
  await page.mouse.down()
  await page.mouse.move(developer.x + 200, developer.y + 120, { steps: 5 })
  await page.mouse.up()
  const [developer2, editor2] = [await box(page, 'Developer'), await box(page, 'Canvas editor')]
  // Both nodes moved together, so the distance between them is the same.
  expect(editor2.x - developer2.x).toBeCloseTo(editor.x - developer.x, 0)
  expect(editor2.y - developer2.y).toBeCloseTo(editor.y - developer.y, 0)
})
test('the text survives a reload', async ({ page }) => {
  await setText(page, TWO)
  await expect(node(page, 'Users')).toBeVisible()
  // The text is stored shortly after the last change.
  await page.waitForTimeout(800)
  await page.reload()
  await expect(node(page, 'Users')).toBeVisible()
  await expect(node(page, 'Canvas editor')).toHaveCount(0)
})
test('export downloads each file and import replaces the project with the chosen files', async ({ page }) => {
  await setText(page, TWO)
  await expect(node(page, 'Users')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export' }).click()
  expect((await download).suggestedFilename()).toBe('main.flow')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import' }).click()
  await (await chooser).setFiles([
    { name: 'people.flow', mimeType: 'text/plain', buffer: Buffer.from('user Imported') },
    { name: 'main.flow', mimeType: 'text/plain', buffer: Buffer.from('diagram Main { use Imported }') },
  ])
  await expect(node(page, 'Imported')).toBeVisible()
  await expect(node(page, 'Customer')).toHaveCount(0)
  await expect(files(page).getByRole('tab')).toHaveText(['people.flow', 'main.flow'])
})
test('a second file can use what the first declares, and each problem opens its file', async ({ page }) => {
  await setText(page, 'user Customer\ndatabase Users')
  // The fixture accepts the name prompt with the name it suggests.
  await files(page).getByRole('button', { name: 'New file' }).click()
  await expect(files(page).getByRole('tab', { name: 'file2.flow' })).toHaveAttribute('aria-selected', 'true')
  await setText(page, 'diagram Main { Customer -> Users "reads" }')
  await expect(page.locator('.link-label', { hasText: 'reads' })).toBeVisible()
  // A mistake in the first file, made while the second is open, is listed with its file and marks its tab.
  await files(page).getByRole('tab', { name: 'main.flow' }).click()
  await setText(page, 'user Customer\ndatabase Users\nuser {')
  await files(page).getByRole('tab', { name: 'file2.flow' }).click()
  await expect(page.locator('.diagnostics li')).toContainText('main.flow:3:')
  await expect(files(page).getByRole('tab', { name: 'main.flow' })).toHaveClass(/has-errors/)
  await page.locator('.diagnostics li button').click()
  await expect(files(page).getByRole('tab', { name: 'main.flow' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.monaco-editor .squiggly-error').first()).toBeVisible()
})
test('files survive a reload, and deleting one removes what it declared', async ({ page }) => {
  await setText(page, 'user Customer\ndiagram Main { use Customer }')
  await files(page).getByRole('button', { name: 'New file' }).click()
  await setText(page, 'database Users\ndiagram Other { use Users }')
  await expect(page.getByRole('tablist', { name: 'Diagrams' }).getByRole('tab')).toHaveCount(2)
  await page.waitForTimeout(800)
  await page.reload()
  await expect(files(page).getByRole('tab')).toHaveText(['main.flow', 'file2.flow'])
  await files(page).getByRole('button', { name: 'Delete file2.flow' }).click()
  await expect(files(page).getByRole('tab')).toHaveText(['main.flow'])
  await expect(page.getByRole('tablist', { name: 'Diagrams' }).getByRole('tab')).toHaveCount(1)
})
test('New project brings back the starter', async ({ page }) => {
  await setText(page, 'user Only\ndiagram Main { use Only }')
  await expect(node(page, 'Only')).toBeVisible()
  await page.getByRole('button', { name: 'New project' }).click()
  await expect(node(page, 'Canvas editor')).toBeVisible()
})

test('full screen hides the text, and Show text or Escape brings it back', async ({ page }) => {
  await expect(page.locator('.editor-pane')).toBeVisible()
  const before = (await page.locator('.chart-pane').boundingBox())!
  await page.getByRole('button', { name: 'Full screen' }).click()
  await expect(page.locator('.editor-pane')).toBeHidden()
  await expect(node(page, 'Developer')).toBeVisible()
  expect((await page.locator('.chart-pane').boundingBox())!.width).toBeGreaterThan(before.width)
  await page.getByRole('button', { name: 'Show text' }).click()
  await expect(page.locator('.editor-pane')).toBeVisible()
  await page.getByRole('button', { name: 'Full screen' }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.editor-pane')).toBeVisible()
})
test('a narrow window stacks the editor above the chart', async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 800 })
  await expect(node(page, 'Developer')).toBeVisible()
  const editor = (await page.locator('.editor-pane').boundingBox())!
  const chart = (await page.locator('.chart-pane').boundingBox())!
  expect(chart.width).toBeGreaterThan(500)
  expect(chart.y).toBeGreaterThanOrEqual(editor.y + editor.height - 1)
})

test('clicking a resource lists everything about it, and clicking the empty chart closes the panel', async ({ page }) => {
  await setText(
    page,
    `database Users "User table" note "One row per account" todo "Add backups"
component Auth { in token : string }
diagram Main { Auth -> Users }`,
  )
  const panel = page.getByRole('complementary', { name: 'Resource information' })
  await expect(panel).toHaveCount(0)
  await node(page, 'User table').click()
  await expect(panel.getByRole('heading', { name: 'User table' })).toBeVisible()
  await expect(panel).toContainText('Database')
  await expect(panel).toContainText('One row per account')
  await expect(panel).toContainText('todo (open): Add backups')
  // A component lists its ports too, and the panel follows the selection.
  await node(page, 'Auth').click()
  await expect(panel.getByRole('heading', { name: 'Auth' })).toBeVisible()
  await expect(panel).toContainText('token : string')
  await page.getByRole('button', { name: 'Close information' }).click()
  await expect(panel).toHaveCount(0)
  await node(page, 'Auth').click()
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
  await expect(panel).toHaveCount(0)
})
test('a link label is drawn above every link line, selected node or not', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await box(page, 'DSL app')
  const label = page.locator('.link-label', { hasText: 'writes DSL text' })
  // The topmost element at the label's centre must be the label; a line over it would be an <svg> path instead.
  const topIsLabel = async () => {
    const b = (await label.boundingBox())!
    return label.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), { x: b.x + b.width / 2, y: b.y + b.height / 2 })
  }
  expect(await topIsLabel()).toBe(true)
  await node(page, 'DSL app').click()
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(1)
  expect(await topIsLabel()).toBe(true)
})

// The colour --backlink resolves to, as the browser reports a computed stroke.
const backColour = (page: Page) =>
  page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'))
    probe.style.color = 'var(--backlink)'
    const colour = getComputedStyle(probe).color
    probe.remove()
    return colour
  })
const strokes = (page: Page) => page.locator('.react-flow__edge-path').evaluateAll((els) => els.map((e) => ({ cls: e.getAttribute('class') ?? '', stroke: getComputedStyle(e).stroke })))
const lowest = async (page: Page, selector: string) => {
  let low = -Infinity
  for (const p of await page.locator(selector).all()) {
    const b = (await p.boundingBox())!
    low = Math.max(low, b.y + b.height)
  }
  return low
}
for (const scheme of ['dark', 'light'] as const) {
  test(`the starter's measured link loops under both nodes in the back-link colour (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await node(page, 'DSL app').dblclick()
    const [scheduler, canvas] = [await box(page, 'LayoutScheduler'), await box(page, 'ReadOnlyCanvas')]
    const label = page.locator('.link-label', { hasText: 'measured' })
    await expect(label).toBeVisible()
    const nodesBottom = Math.max(scheduler.y + scheduler.height, canvas.y + canvas.height)
    const l = (await label.boundingBox())!
    // The label sits on the bottom run, under both nodes.
    expect(l.y).toBeGreaterThan(nodesBottom)
    expect(await lowest(page, '.react-flow__edge-path.link-back')).toBeGreaterThan(nodesBottom)
    const colour = await backColour(page)
    const back = (await strokes(page)).filter((s) => s.cls.includes('link-back'))
    expect(back.length).toBeGreaterThan(0)
    for (const s of back) expect(s.stroke).toBe(colour)
    // A forward link keeps the ordinary colour.
    expect((await strokes(page)).some((s) => !s.cls.includes('link-back') && s.stroke !== colour)).toBe(true)
  })
}
test('two port back links between the same pair run in different lanes, and a merged pair shares its last stretch', async ({ page }) => {
  await setText(page, `component A { out o : string out p : string }\ncomponent B { in i : string in j : string }\ndiagram Main {\nB -> A\nA.o -> B.i "one"\nA.p -> B.j "two"\n}`)
  await expect(page.getByText('No problems')).toBeVisible()
  const [a, b] = [await box(page, 'A'), await box(page, 'B')]
  expect(b.x).toBeLessThan(a.x)
  const one = page.locator('.link-label', { hasText: 'one' })
  const two = page.locator('.link-label', { hasText: 'two' })
  await expect(two).toBeVisible()
  const [y1, y2] = [(await one.boundingBox())!.y, (await two.boundingBox())!.y]
  expect(Math.abs(y1 - y2)).toBeGreaterThanOrEqual(20)
  expect(Math.min(y1, y2)).toBeGreaterThan(Math.max(a.y + a.height, b.y + b.height))
  await setText(page, `component A { out o : string out p : string }\ncomponent B { in i : string }\ndiagram Main {\nB -> A\nA.o -> B.i "one"\nA.p -> B.i "two"\n}`)
  await expect(page.locator('.react-flow__edge-path.link-back')).toHaveCount(2)
  // Both end on the same port with the arrowhead on the line, so their paths share the final point.
  const ends = await page.locator('.react-flow__edge-path.link-back').evaluateAll((els) => els.map((e) => (e as SVGPathElement).getPointAtLength((e as SVGPathElement).getTotalLength())).map((p) => `${Math.round(p.x)},${Math.round(p.y)}`))
  expect(new Set(ends).size).toBe(1)
})
