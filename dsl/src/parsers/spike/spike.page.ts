import RustWorker from './spike.worker?worker'

// Spike page: parses the source passed to window.parseInWorker and returns the worker's summary.
declare global {
  interface Window {
    parseInWorker: (src: string) => Promise<unknown>
  }
}
window.parseInWorker = (src) =>
  new Promise((resolve, reject) => {
    // `?worker` is the one form that works in dev (module worker) and in the build (iife, see worker.format).
    const w = new RustWorker()
    w.onmessage = (e) => (w.terminate(), resolve(e.data))
    w.onerror = (e) => (w.terminate(), reject(new Error(e.message)))
    w.postMessage(src)
  })
