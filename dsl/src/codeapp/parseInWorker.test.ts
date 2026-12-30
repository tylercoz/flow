import { afterEach, expect, it, vi } from 'vitest'
import { parseInWorker } from './parseInWorker'

afterEach(() => vi.unstubAllGlobals())

// npm run dev serves the worker as an ES module with imports, so a classic worker dies with
// "Cannot use import statement outside a module". The build hides that; this keeps the option in place.
it('starts the parser worker as a module worker', () => {
  const options: unknown[] = []
  class FakeWorker {
    onmessage: ((e: unknown) => void) | null = null
    onerror: ((e: unknown) => void) | null = null
    constructor(_url: URL, o?: unknown) { options.push(o) }
    postMessage() { this.onmessage?.({ data: { ok: true, facts: {} } }) }
    terminate() {}
  }
  vi.stubGlobal('Worker', FakeWorker)
  return parseInWorker({}).then(() => expect(options).toEqual([{ type: 'module' }]))
})
