import { ChangeSignal } from '../domain/ChangeSignal'
import type { ObservableStore } from '../domain/ObservableStore'
import type { Workspace } from '../domain/Workspace'
import { compileProject, type CompileResult, type SourceFile } from '../language/compileSource'
import type { Diagnostic } from '../language/diagnostics'
import { fileNameProblem } from './fileNames'
import type { ProjectStorage } from './ProjectStorage'
type Compile = (files: readonly SourceFile[]) => CompileResult
// `id` stays the same when the file is renamed, so the editor keeps the file's undo history.
export type ProjectFile = { readonly id: string; readonly name: string; readonly text: string }
// The one project: its files, the one being edited, what the files say is wrong, and the chart of the last files that had
// no errors. It looks like a Workspace to the Navigator (`root`, `diagrams`) and always reads the shown one, so the
// Navigator keeps working when a new Workspace replaces the old; ids come from names, so its path survives the swap.
export class LiveProject implements ObservableStore {
  private readonly signal = new ChangeSignal()
  private readonly storage: Pick<ProjectStorage, 'save'>
  private readonly compile: Compile
  private readonly swapListeners: (() => void)[] = []
  private _files: readonly ProjectFile[]
  private _activeId: string
  private _diagnostics: readonly Diagnostic[] = []
  private shown: Workspace
  subscribe = this.signal.subscribe
  getVersion = this.signal.getVersion
  constructor(files: readonly SourceFile[], storage: Pick<ProjectStorage, 'save'>, compile: Compile = compileProject) {
    this.storage = storage
    this.compile = compile
    this._files = withIds(files)
    this._activeId = this._files[0].id
    // Files that fail on first load show an empty chart; it is the compile of nothing, which cannot fail.
    this.shown = compile([]).workspace!
    this.recompile()
  }
  get files(): readonly ProjectFile[] {
    return this._files
  }
  // The file in the editor.
  get active(): ProjectFile {
    return this._files.find((f) => f.id === this._activeId)!
  }
  get diagnostics(): readonly Diagnostic[] {
    return this._diagnostics
  }
  // The last good chart, so it is shown while the files have errors.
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
  setActive(id: string): void {
    if (id === this._activeId || !this.byId(id)) return
    this._activeId = id
    this.signal.notify()
  }
  setText(id: string, text: string): void {
    const file = this.byId(id)
    if (!file || file.text === text) return
    this.change(this._files.map((f) => (f === file ? { ...f, text } : f)))
  }
  // Why `name` cannot be given to a new file, or to the file `id` when it is renamed; null when it can.
  nameProblem(name: string, id?: string): string | null {
    return fileNameProblem(name, this._files.filter((f) => f.id !== id).map((f) => f.name))
  }
  // Adds an empty file after the others and opens it. The caller checks the name with nameProblem first.
  addFile(name: string): void {
    this.assertName(name)
    const file = { id: crypto.randomUUID(), name, text: '' }
    this._activeId = file.id
    this.change([...this._files, file])
  }
  renameFile(id: string, name: string): void {
    this.assertName(name, id)
    this.change(this._files.map((f) => (f.id === id ? { ...f, name } : f)))
  }
  // The last file stays, since the editor always shows one. Removing the open file opens its neighbour.
  removeFile(id: string): void {
    const index = this._files.findIndex((f) => f.id === id)
    if (index < 0 || this._files.length === 1) return
    const files = this._files.filter((f) => f.id !== id)
    if (id === this._activeId) this._activeId = files[Math.min(index, files.length - 1)].id
    this.change(files)
  }
  // Import and New: the given files become the project. A file whose name is kept keeps its id, so the editor writes
  // the new text into it as an edit that Undo can take back.
  replace(files: readonly SourceFile[]): void {
    const byName = new Map(this._files.map((f) => [f.name, f.id]))
    const next = files.map((f) => ({ id: byName.get(f.name) ?? crypto.randomUUID(), name: f.name, text: f.text }))
    this._activeId = next[0].id
    this.change(next)
  }
  private byId(id: string): ProjectFile | undefined {
    return this._files.find((f) => f.id === id)
  }
  private assertName(name: string, id?: string): void {
    const problem = this.nameProblem(name, id)
    if (problem) throw new Error(problem)
  }
  private change(files: readonly ProjectFile[]): void {
    this._files = files
    this.storage.save(files)
    this.recompile()
    this.signal.notify()
  }
  private recompile(): void {
    const result = this.compile(this._files)
    this._diagnostics = result.diagnostics
    if (result.workspace) {
      this.shown = result.workspace
      this.swapListeners.forEach((l) => l())
    }
  }
}
function withIds(files: readonly SourceFile[]): ProjectFile[] {
  if (files.length === 0) throw new Error('A project has at least one file')
  return files.map((f) => ({ id: crypto.randomUUID(), name: f.name, text: f.text }))
}
