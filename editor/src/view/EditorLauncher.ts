import { ChangeSignal } from '../domain/ChangeSignal'
import type { ObservableStore } from '../domain/ObservableStore'
export type OpenEditor = { kind: 'definition' | 'entries' | 'members'; resourceId: string }
// One place decides which Resource editor dialog is open, so the breadcrumb, the Inspector and menus share it.
export class EditorLauncher implements ObservableStore {
  private signal = new ChangeSignal()
  private open: OpenEditor | null = null
  subscribe = this.signal.subscribe
  getVersion = this.signal.getVersion
  get current(): OpenEditor | null {
    return this.open
  }
  openDefinition(resourceId: string): void {
    this.set({ kind: 'definition', resourceId })
  }
  openEntries(resourceId: string): void {
    this.set({ kind: 'entries', resourceId })
  }
  openMembers(resourceId: string): void {
    this.set({ kind: 'members', resourceId })
  }
  close(): void {
    if (this.open === null) return
    this.open = null
    this.signal.notify()
  }
  private set(next: OpenEditor): void {
    this.open = next
    this.signal.notify()
  }
}
