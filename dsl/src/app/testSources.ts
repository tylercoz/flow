// Every unit test file as source text, for the test that checks tests.flow. It lives apart from that test because a
// test file's own glob leaves the test itself out.
export const TEST_SOURCES = import.meta.glob<string>('/src/**/*.test.ts', { query: '?raw', import: 'default', eager: true })
