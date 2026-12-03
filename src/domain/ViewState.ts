import { ChangeSignal } from './ChangeSignal'
import type { EditLock } from './EditLock'
import type { ObservableStore } from './ObservableStore'
// Each option shows or hides one part of the diagram. All on is the Edit mode; turning any off enters View Mode.
export const VIEW_OPTIONS = {
  ports: { label: 'Ports' },
} as const
export type ViewOption = keyof typeof VIEW_OPTIONS
export const VIEW_OPTION_IDS = Object.keys(VIEW_OPTIONS) as ViewOption[]
// View Mode locks the Workspace, so nothing can change while a part of the diagram is hidden.
// Not saved with the project: a reload always opens with every option on.
export class ViewState implements ObservableStore {
  private readonly signal = new ChangeSignal()
  private readonly on = new Set<ViewOption>(VIEW_OPTION_IDS)
  private readonly lock: EditLock
  constructor(lock: EditLock) {
    this.lock = lock
  }
  subscribe = this.signal.subscribe
  getVersion = this.signal.getVersion
  isOn(option: ViewOption): boolean {
    return this.on.has(option)
  }
  // True in View Mode.
  get readOnly(): boolean {
    return this.on.size < VIEW_OPTION_IDS.length
  }
  // Changes whenever a node's Handles may change, so a canvas can remount on it.
  get signature(): string {
    return VIEW_OPTION_IDS.filter((o) => this.on.has(o)).join()
  }
  setOption(option: ViewOption, on: boolean): void {
    if (this.on.has(option) === on) return
    if (on) this.on.add(option)
    else this.on.delete(option)
    this.lock.setLocked(this.readOnly)
    this.signal.notify()
  }
}
