import type { Notifier } from '../domain/Notifier'
import type { Scheduler, TimerHandle } from '../domain/Scheduler'
export const STORAGE_KEY = 'flow-dsl.source'
// Within the second the requirements allow after a change.
export const SAVE_DELAY_MS = 500
const FAILED = 'storage'
// Keeps the DSL text in the browser. Writes wait for a pause in typing, and a failed read or write is shown to the
// user instead of being ignored, since an unsaved edit is lost on reload.
export class ProjectStorage {
  private readonly storage: Pick<Storage, 'getItem' | 'setItem'>
  private readonly scheduler: Scheduler
  private readonly notifier: Notifier
  private readonly delay: number
  private pending: string | null = null
  private handle: TimerHandle | null = null
  constructor(storage: Pick<Storage, 'getItem' | 'setItem'>, scheduler: Scheduler, notifier: Notifier, delay = SAVE_DELAY_MS) {
    this.storage = storage
    this.scheduler = scheduler
    this.notifier = notifier
    this.delay = delay
  }
  // Null when nothing is stored or storage cannot be read.
  load(): string | null {
    try {
      return this.storage.getItem(STORAGE_KEY)
    } catch (e) {
      this.notifier.post(FAILED, `Could not read the saved text: ${describe(e)}`, 'persistent')
      return null
    }
  }
  save(text: string): void {
    this.pending = text
    if (this.handle !== null) this.scheduler.cancel(this.handle)
    this.handle = this.scheduler.set(() => this.flush(), this.delay)
  }
  // Writes now. Also called when the page is hidden, because a timer may never fire there.
  flush(): void {
    if (this.handle !== null) this.scheduler.cancel(this.handle)
    this.handle = null
    if (this.pending === null) return
    const text = this.pending
    this.pending = null
    try {
      this.storage.setItem(STORAGE_KEY, text)
      this.notifier.clear(FAILED)
    } catch (e) {
      this.notifier.post(FAILED, `Could not save the text: ${describe(e)}`, 'persistent')
    }
  }
}
const describe = (e: unknown): string => (e instanceof Error ? e.message : String(e))
