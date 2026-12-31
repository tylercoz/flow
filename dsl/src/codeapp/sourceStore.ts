import type { Sidecar } from '../compilerfacts/sidecar'
import type { HideSettings } from '../hiding/applyHiding'

/** Where the picked source files, and the chart settings with the opened level, live between visits. Injected so tests use a memory copy. */
export interface SourceStore {
  load(): Promise<Record<string, string> | null>
  save(files: Record<string, string>): Promise<void>
  loadSettings(): Promise<HideSettings | null>
  saveSettings(settings: HideSettings): Promise<void>
  /** Compiler facts loaded for the saved crate. A new crate (`save`) drops them. */
  loadFacts(): Promise<Sidecar | null>
  saveFacts(sidecar: Sidecar | null): Promise<void>
  clear(): Promise<void>
}

export class MemorySourceStore implements SourceStore {
  private files: Record<string, string> | null = null
  private settings: HideSettings | null = null
  private sidecar: Sidecar | null = null
  async load() { return this.files ? { ...this.files } : null }
  async save(files: Record<string, string>) { this.files = { ...files }; this.settings = null; this.sidecar = null }
  async loadFacts() { return this.sidecar }
  async saveFacts(sidecar: Sidecar | null) { this.sidecar = sidecar }
  async loadSettings() { return this.settings }
  async saveSettings(settings: HideSettings) { this.settings = settings }
  async clear() { this.files = null; this.settings = null; this.sidecar = null }
}

const DB = 'flow-code'
const STORE = 'sources'
const KEY = 'crate'
const FACTS_KEY = 'facts'
const SETTINGS_KEY = 'flow-code.settings' // localStorage key

/** One record holds the whole crate, so a save replaces the old crate in one transaction. The settings sit in localStorage. */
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
  // A new crate starts from the default settings: the old crate's settings name ids that may not exist in it.
  async save(files: Record<string, string>) { localStorage.removeItem(SETTINGS_KEY); await this.run('readwrite', (s) => s.delete(FACTS_KEY)); await this.run('readwrite', (s) => s.put(files, KEY)) }
  async loadFacts() { return (await this.run<Sidecar | undefined>('readonly', (s) => s.get(FACTS_KEY))) ?? null }
  async saveFacts(sidecar: Sidecar | null) {
    if (sidecar) await this.run('readwrite', (s) => s.put(sidecar, FACTS_KEY))
    else await this.run('readwrite', (s) => s.delete(FACTS_KEY))
  }
  // Settings go to localStorage, not IndexedDB: the write is done before the call returns, so a click then an
  // immediate reload keeps it (an IndexedDB write can still be pending when the page goes).
  async loadSettings() {
    const text = localStorage.getItem(SETTINGS_KEY)
    try {
      return text ? (JSON.parse(text) as HideSettings) : null
    } catch {
      return null // a broken saved value means default settings, not a crate that fails to open
    }
  }
  async saveSettings(settings: HideSettings) { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)) }
  async clear() { localStorage.removeItem(SETTINGS_KEY); await this.run('readwrite', (s) => s.delete(FACTS_KEY)); await this.run('readwrite', (s) => s.delete(KEY)) }
}
