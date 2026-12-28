import { ChangeSignal } from '../domain/ChangeSignal'
import type { ObservableStore } from '../domain/ObservableStore'
import type { Workspace } from '../domain/Workspace'
import { compileSource, type CompileResult } from '../language/compileSource'
import type { Diagnostic } from '../language/diagnostics'
import type { ProjectStorage } from './ProjectStorage'
type Compile = (text: string) => CompileResult
// The one project: its text, what that text says is wrong with it, and the chart of the last text that had no errors.
// It looks like a Workspace to the Navigator (`root`, `diagrams`) and always reads the shown one, so the Navigator keeps
// working when a new Workspace replaces the old; ids come from names, so its path survives the swap.
export class LiveProject implements ObservableStore {
  private readonly signal = new ChangeSignal()
  private readonly storage: Pick<ProjectStorage, 'save'>
  private readonly compile: Compile
  private readonly swapListeners: (() => void)[] = []
  private _text: string
  private _diagnostics: readonly Diagnostic[]
  private shown: Workspace
  subscribe = this.signal.subscribe
  getVersion = this.signal.getVersion
  constructor(text: string, storage: Pick<ProjectStorage, 'save'>, compile: Compile = compileSource) {
    this.storage = storage
    this.compile = compile
    this._text = text
    const result = compile(text)
    this._diagnostics = result.diagnostics
    // Text that fails on first load shows an empty chart; it is the compile of nothing, which cannot fail.
    this.shown = result.workspace ?? compile('').workspace!
  }
  get text(): string {
    return this._text
  }
  get diagnostics(): readonly Diagnostic[] {
    return this._diagnostics
  }
  // The last good chart, so it is shown while the text has errors.
  get workspace(): Workspace {
    return this.shown
  }
  get root(): Workspace['root'] {
    return this.shown.root
  }
  get diagrams(): Workspace['diagrams'] {
    return this.shown.diagrams
  }
  // Called before subscribers hear of a new workspace, so a Navigator can leave a level that no longer exists first.
  onSwap(listener: () => void): void {
    this.swapListeners.push(listener)
  }
  setText(text: string): void {
    if (text === this._text) return
    this._text = text
    this.storage.save(text)
    const result = this.compile(text)
    this._diagnostics = result.diagnostics
    if (result.workspace) {
      this.shown = result.workspace
      this.swapListeners.forEach((l) => l())
    }
    this.signal.notify()
  }
}
