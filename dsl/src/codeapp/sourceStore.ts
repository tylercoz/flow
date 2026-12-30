/** Where the picked source files live between visits. Injected so tests use a memory copy. */
export interface SourceStore {
  load(): Promise<Record<string, string> | null>
  save(files: Record<string, string>): Promise<void>
  clear(): Promise<void>
}

export class MemorySourceStore implements SourceStore {
  private files: Record<string, string> | null = null
  async load() { return this.files ? { ...this.files } : null }
  async save(files: Record<string, string>) { this.files = { ...files } }
  async clear() { this.files = null }
}

const DB = 'flow-code'
const STORE = 'sources'
const KEY = 'crate'

/** One record holds the whole crate, so a save replaces the old crate in one transaction. */
export class IndexedDbSourceStore implements SourceStore {
  private readonly factory: IDBFactory
  constructor(factory: IDBFactory = indexedDB) { this.factory = factory }

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = this.factory.open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }

  private async run<T>(mode: IDBTransactionMode, make: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.open()
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode)
        const req = make(tx.objectStore(STORE))
        tx.oncomplete = () => resolve(req.result)
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      })
    } finally {
      db.close()
    }
  }

  async load() { return (await this.run<Record<string, string> | undefined>('readonly', (s) => s.get(KEY))) ?? null }
  async save(files: Record<string, string>) { await this.run('readwrite', (s) => s.put(files, KEY)) }
  async clear() { await this.run('readwrite', (s) => s.delete(KEY)) }
}
