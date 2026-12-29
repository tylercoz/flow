import type { Notifier } from '../domain/Notifier'
import type { Scheduler, TimerHandle } from '../domain/Scheduler'
import type { SourceFile } from '../language/compileSource'
import { DEFAULT_FILE } from './fileNames'
export const STORAGE_KEY = 'flow-dsl.project'
// Where the one text was kept before a project had several files. It is read when there is no project yet and left
// in place, so going back to an older build still finds it.
export const LEGACY_KEY = 'flow-dsl.source'
// A saved project that cannot be read is copied here before the next save replaces it.
export const DAMAGED_KEY = 'flow-dsl.project.damaged'
// Within the second the requirements allow after a change.
export const SAVE_DELAY_MS = 500
const FAILED = 'storage'
type Saved = { files: SourceFile[] }
// Keeps the project's files in the browser. Writes wait for a pause in typing, and a failed read or write is shown to
// the user instead of being ignored, since an unsaved edit is lost on reload.
export class ProjectStorage {
  private readonly storage: Pick<Storage, 'getItem' | 'setItem'>
  private readonly scheduler: Scheduler
  private readonly notifier: Notifier
  private readonly delay: number
  private pending: readonly SourceFile[] | null = null
  private handle: TimerHandle | null = null
  constructor(storage: Pick<Storage, 'getItem' | 'setItem'>, scheduler: Scheduler, notifier: Notifier, delay = SAVE_DELAY_MS) {
    this.storage = storage
    this.scheduler = scheduler
    this.notifier = notifier
    this.delay = delay
  }
  // Null when nothing is stored or storage cannot be read.
  load(): SourceFile[] | null {
    let raw: string | null
    try {
      raw = this.storage.getItem(STORAGE_KEY)
      if (raw === null) {
        const legacy = this.storage.getItem(LEGACY_KEY)
        return legacy === null ? null : [{ name: DEFAULT_FILE, text: legacy }]
      }
    } catch (e) {
      this.notifier.post(FAILED, `Could not read the saved text: ${describe(e)}`, 'persistent')
      return null
    }
    const files = parseSaved(raw)
    if (files) return files
    try {
      this.storage.setItem(DAMAGED_KEY, raw)
      this.notifier.post(FAILED, `The saved project could not be read, so a new one was started. The old data is kept under ${DAMAGED_KEY}.`, 'persistent')
    } catch (e) {
      this.notifier.post(FAILED, `The saved project could not be read or kept aside: ${describe(e)}`, 'persistent')
    }
    return null
  }
  save(files: readonly SourceFile[]): void {
    this.pending = files
    if (this.handle !== null) this.scheduler.cancel(this.handle)
    this.handle = this.scheduler.set(() => this.flush(), this.delay)
  }
  // Writes now. Also called when the page is hidden, because a timer may never fire there.
  flush(): void {
    if (this.handle !== null) this.scheduler.cancel(this.handle)
    this.handle = null
    if (this.pending === null) return
    const saved: Saved = { files: this.pending.map((f) => ({ name: f.name, text: f.text })) }
    this.pending = null
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(saved))
      this.notifier.clear(FAILED)
    } catch (e) {
      this.notifier.post(FAILED, `Could not save the text: ${describe(e)}`, 'persistent')
    }
  }
}
// Null when the value is not a project this app wrote: not JSON, no files, or a file without a name or text.
function parseSaved(raw: string): SourceFile[] | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  const files = (value as Partial<Saved> | null)?.files
  if (!Array.isArray(files) || files.length === 0) return null
  const valid = files.every((f: unknown) => typeof (f as SourceFile)?.name === 'string' && typeof (f as SourceFile).text === 'string')
  return valid ? files.map((f: SourceFile) => ({ name: f.name, text: f.text })) : null
}
const describe = (e: unknown): string => (e instanceof Error ? e.message : String(e))
