// The unit tests one test file holds for a Resource. `note` says what the test checks, when the text says so.
export type UnitTest = { title: string; note?: string }
export type TestBlock = { file: string; tests: UnitTest[] }
// The spec file an end-to-end diagram stands for.
export type E2eInfo = { file: string }
export const copyTestBlocks = (blocks: readonly TestBlock[]): TestBlock[] => blocks.map((b) => ({ file: b.file, tests: b.tests.map((t) => ({ ...t })) }))
