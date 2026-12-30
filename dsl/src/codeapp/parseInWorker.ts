import type { FactList } from '../facts/types'

/** Parses in a Worker so a big crate does not freeze typing or the chart. One worker per call, then it is stopped. */
export function parseInWorker(files: Record<string, string>): Promise<FactList> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../parsers/rust/rust.worker.ts', import.meta.url), { type: 'module' }) // dev serves this worker as an ES module with imports; a classic worker would fail there. The build bundles it either way (worker.format iife)
    worker.onmessage = (e: MessageEvent<{ ok: true; facts: FactList } | { ok: false; error: string }>) => {
      worker.terminate()
      if (e.data.ok) resolve(e.data.facts)
      else reject(new Error(e.data.error))
    }
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message)) }
    worker.postMessage(files)
  })
}
