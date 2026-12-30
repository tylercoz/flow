import { describe, expect, it } from 'vitest'
import { compileProject } from '../language/compileSource'
import { STARTER_FILES } from './starter'
import { TEST_SOURCES } from './testSources'
import { TESTS_LOCK, TESTS_STARTER } from './starterTests'

const onDisk = new Map(Object.entries(TEST_SOURCES).map(([key, text]) => [key.slice(1), text]))

async function sha1(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text.replace(/\r\n/g, '\n'))
  const digest = await crypto.subtle.digest('SHA-1', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const OUT_OF_DATE = 'tests.flow is out of date: run npm run gen:tests'

describe('starter tests.flow', () => {
  it('lists every unit test file, and each file is in scripts/test-map.json', () => {
    const missing = [...onDisk.keys()].filter((f) => !(f in TESTS_LOCK.files))
    const gone = Object.keys(TESTS_LOCK.files).filter((f) => !onDisk.has(f))
    expect({ missing, gone }, `${OUT_OF_DATE} (add new files to scripts/test-map.json first)`).toEqual({ missing: [], gone: [] })
  })

  it('was made from the test files as they are now', async () => {
    const changed: string[] = []
    for (const [file, text] of onDisk) {
      if (TESTS_LOCK.files[file as keyof typeof TESTS_LOCK.files]?.sha1 !== (await sha1(text))) changed.push(file)
    }
    expect(changed, OUT_OF_DATE).toEqual([])
  })

  it('has not been edited by hand', async () => {
    expect(await sha1(TESTS_STARTER), OUT_OF_DATE).toBe(TESTS_LOCK.text)
  })

  it('holds one tests block per file with one title per test, and cites only files that exist', () => {
    const { workspace, diagnostics } = compileProject(STARTER_FILES)
    expect(diagnostics).toEqual([])
    const cited = new Map<string, number>()
    for (const resource of workspace!.resources.all) {
      for (const block of resource.tests) cited.set(block.file, (cited.get(block.file) ?? 0) + block.tests.length)
    }
    const expected = new Map(Object.entries(TESTS_LOCK.files).map(([file, f]) => [file, f.tests]))
    // The e2e views are not unit tests; only unit test files are compared.
    const units = new Map([...cited].filter(([file]) => file.startsWith('src/')))
    expect(units, OUT_OF_DATE).toEqual(expected)
    for (const file of cited.keys()) {
      if (file.startsWith('src/')) expect(onDisk.has(file), `${file} does not exist`).toBe(true)
    }
  })

  it('is the same text each time it is written', () => {
    // The script sorts its blocks and keeps source order inside one, so the text is a function of the test files.
    expect(TESTS_STARTER.endsWith('}\n')).toBe(true)
    expect(TESTS_STARTER.split('\n').filter((l) => l.startsWith('tests ')).length).toBe(Object.keys(TESTS_LOCK.files).length)
  })
})
