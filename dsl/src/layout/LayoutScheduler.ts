import { ChangeSignal } from '../domain/ChangeSignal'
import type { ComponentDefinition } from '../domain/ComponentDefinition'
import type { Diagram } from '../domain/Diagram'
import type { ObservableStore } from '../domain/ObservableStore'
import type { Scheduler, TimerHandle } from '../domain/Scheduler'
import type { LayoutEngine, LayoutResult } from './LayoutGraph'
import type { LayoutGraphBuilder } from './LayoutGraphBuilder'
// Within the 300 ms the requirements allow after the last edit.
export const LAYOUT_DELAY_MS = 200
export type LayoutTarget = { diagram: Diagram; owner: ComponentDefinition | null }
// Runs layout for the diagram on screen. Edits arrive in bursts, so a request waits for a quiet moment; a result that
// is no longer the latest request's is dropped. Results are kept per diagram, so going back to a level shows it at once.
export class LayoutScheduler implements ObservableStore {
  private readonly signal = new ChangeSignal()
  private readonly builder: LayoutGraphBuilder
  private readonly engine: LayoutEngine
  private readonly timers: Scheduler
  private readonly delay: number
  private readonly results = new Map<string, LayoutResult>()
  private handle: TimerHandle | null = null
  private latest = 0
  private _error: string | null = null
  subscribe = this.signal.subscribe
  getVersion = this.signal.getVersion
  constructor(builder: LayoutGraphBuilder, engine: LayoutEngine, timers: Scheduler, delay = LAYOUT_DELAY_MS) {
    this.builder = builder
    this.engine = engine
    this.timers = timers
    this.delay = delay
  }
  resultFor(diagramId: string): LayoutResult | undefined {
    return this.results.get(diagramId)
  }
  // The last layout failure, cleared by the next success.
  get error(): string | null {
    return this._error
  }
  // `immediate` is for opening a level, where waiting would only show an empty chart.
  request(target: LayoutTarget, immediate = false): void {
    if (this.handle !== null) this.timers.cancel(this.handle)
    const token = ++this.latest
    const run = (): void => {
      this.handle = null
      void this.run(target, token)
    }
    if (immediate) run()
    else this.handle = this.timers.set(run, this.delay)
  }
  private async run(target: LayoutTarget, token: number): Promise<void> {
    try {
      const result = await this.engine.layout(this.builder.build(target.diagram, target.owner))
      if (token !== this.latest) return
      this.results.set(target.diagram.id, result)
      this._error = null
    } catch (e) {
      if (token !== this.latest) return
      this._error = e instanceof Error ? e.message : String(e)
    }
    this.signal.notify()
  }
  // A new workspace replaces every diagram, so what was laid out before is stale.
  reset(): void {
    this.results.clear()
    this.latest++
    if (this.handle !== null) this.timers.cancel(this.handle)
    this.handle = null
    this.signal.notify()
  }
}
