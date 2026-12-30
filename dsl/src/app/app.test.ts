import { describe, expect, it } from 'vitest'
import { Navigator } from '../domain/Navigator'
import { Notifier } from '../domain/Notifier'
import { compileProject, compileSource, type SourceFile } from '../language/compileSource'
import { DEFAULT_FILE, fileNameProblem, normalizeFileName, uniqueFileNames } from './fileNames'
import { LiveProject } from './LiveProject'
import { DAMAGED_KEY, LEGACY_KEY, ProjectStorage, SAVE_DELAY_MS, STORAGE_KEY } from './ProjectStorage'
import { STARTER, STARTER_FILES } from './starter'
type Pending = { fn: () => void; ms: number } | null
function fakeTimers() {
  const pending: Pending[] = []
  return {
    pending,
    set: (fn: () => void, ms: number) => (pending.push({ fn, ms }) - 1) as unknown as ReturnType<typeof setTimeout>,
    cancel: (h: ReturnType<typeof setTimeout>) => void (pending[h as unknown as number] = null),
    run: () => pending.forEach((p) => p?.fn()),
  }
}
function memoryStorage(failWrites = false) {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (failWrites) throw new Error('quota')
      data.set(k, v)
    },
  }
}
const one = (text: string): SourceFile[] => [{ name: DEFAULT_FILE, text }]
describe('starter', () => {
  it('compiles with no diagnostics', () => {
    const { workspace, diagnostics } = compileSource(STARTER)
    expect(diagnostics).toEqual([])
    expect(workspace!.diagrams.map((d) => d.name)).toEqual(['Main', 'Domain', 'Saving'])
  })
  // The starter is the example of how Flow is built, so a component with nothing inside it would be a gap in the model.
  it('compiles as a project with no diagnostics, and every component has something inside', () => {
    const { workspace, diagnostics } = compileProject(one(STARTER))
    expect(diagnostics).toEqual([])
    const components = workspace!.resources.all.filter((r) => r.kind === 'component')
    expect(components.length).toBeGreaterThan(30)
    const empty = components.filter((r) => r.definition!.diagram.placements.length + r.definition!.diagram.shapes.length === 0)
    expect(empty.map((r) => r.name)).toEqual([])
  })
})
describe('starter files', () => {
  it('are main, tests and e2e, and compile together with no diagnostics', () => {
    expect(STARTER_FILES.map((f) => f.name)).toEqual(['main.flow', 'tests.flow', 'e2e.flow'])
    const { workspace, diagnostics } = compileProject(STARTER_FILES)
    expect(diagnostics).toEqual([])
    expect(workspace!.diagrams.filter((d) => !d.e2e).map((d) => d.name)).toEqual(['Main', 'Domain', 'Saving'])
    expect(workspace!.resources.all.find((r) => r.name === 'Lexer')!.tests.length).toBeGreaterThan(0)
    expect(workspace!.diagrams.find((d) => d.name === 'typing new text redraws the chart')!.diagram.links.map((l) => l.name)).toEqual(['1. types DSL text', '2. text changed', '3. chart redraws'])
  })
})
describe('ProjectStorage', () => {
  const setup = (storage = memoryStorage()) => {
    const timers = fakeTimers()
    const notifier = new Notifier(timers)
    return { timers, notifier, storage, store: new ProjectStorage(storage, timers, notifier) }
  }
  it('writes once, after a pause, with the latest files', () => {
    const { timers, storage, store } = setup()
    store.save(one('a'))
    store.save(one('ab'))
    expect(timers.pending.filter(Boolean)).toHaveLength(1)
    expect(timers.pending.find(Boolean)!.ms).toBe(SAVE_DELAY_MS)
    expect(storage.data.size).toBe(0)
    timers.run()
    expect(JSON.parse(storage.data.get(STORAGE_KEY)!)).toEqual({ files: one('ab') })
  })
  it('writes at once on flush and loads every file in order', () => {
    const { store } = setup()
    expect(store.load()).toBeNull()
    const files = [{ name: 'b.flow', text: 'user B' }, { name: 'a.flow', text: '' }]
    store.save(files)
    store.flush()
    expect(store.load()).toEqual(files)
  })
  // The single text saved before a project had several files.
  it('loads a text saved by an older version as one file, and leaves it in place', () => {
    const { storage, store } = setup()
    storage.data.set(LEGACY_KEY, 'user Old')
    expect(store.load()).toEqual(one('user Old'))
    store.save(one('user New'))
    store.flush()
    expect(storage.data.get(LEGACY_KEY)).toBe('user Old')
    expect(store.load()).toEqual(one('user New'))
  })
  it('keeps damaged saved data aside and says so, instead of loading or losing it', () => {
    for (const raw of ['{not json', '{"files":[]}', '{"files":[{"name":1}]}', 'null']) {
      const { storage, store, notifier } = setup()
      storage.data.set(STORAGE_KEY, raw)
      expect(store.load()).toBeNull()
      expect(storage.data.get(DAMAGED_KEY)).toBe(raw)
      expect(notifier.messages).toHaveLength(1)
    }
  })
  it('shows a failed write instead of ignoring it', () => {
    const { timers, notifier, store } = setup(memoryStorage(true))
    store.save(one('x'))
    timers.run()
    expect(notifier.messages.map((m) => m.text)).toEqual(['Could not save the text: quota'])
  })
  it('shows a failed read and starts empty', () => {
    const timers = fakeTimers()
    const notifier = new Notifier(timers)
    const store = new ProjectStorage({ getItem: () => { throw new Error('blocked') }, setItem: () => {} }, timers, notifier)
    expect(store.load()).toBeNull()
    expect(notifier.messages).toHaveLength(1)
  })
})
describe('file names', () => {
  it('adds the extension and trims', () => {
    expect(normalizeFileName(' auth ')).toBe('auth.flow')
    expect(normalizeFileName('Auth.FLOW')).toBe('Auth.FLOW')
  })
  it('rejects an empty name, a forbidden character and a name taken in another case', () => {
    expect(fileNameProblem('.flow', [])).not.toBeNull()
    expect(fileNameProblem('a/b.flow', [])).not.toBeNull()
    expect(fileNameProblem('Main.flow', ['main.flow'])).not.toBeNull()
    expect(fileNameProblem('other.flow', ['main.flow'])).toBeNull()
  })
  it('makes imported names usable and distinct', () => {
    expect(uniqueFileNames(['a.flow', 'A.flow', 'notes.txt', 'b'])).toEqual(['a.flow', 'A-2.flow', 'notes.flow', 'b.flow'])
  })
})
describe('LiveProject', () => {
  const saved: (readonly SourceFile[])[] = []
  const make = (...texts: string[]) => new LiveProject(texts.map((text, i) => ({ name: `f${i}.flow`, text })), { save: (f) => void saved.push(f) })
  it('compiles the starting files together', () => {
    const project = make('user A', 'diagram Main { use A }')
    expect(project.diagnostics).toEqual([])
    expect(project.workspace.resources.all).toHaveLength(1)
    expect(project.active.name).toBe('f0.flow')
  })
  it('keeps the last good chart while a file has errors, and names the file in the errors', () => {
    const project = make('user A', '')
    const good = project.workspace
    project.setText(project.files[1].id, 'user {')
    expect(project.diagnostics.map((d) => d.range.file)).toEqual(['f1.flow'])
    expect(project.workspace).toBe(good)
    project.setText(project.files[1].id, 'user B')
    expect(project.diagnostics).toEqual([])
    expect(project.workspace.resources.all).toHaveLength(2)
  })
  it('shows an empty chart when the first files are broken', () => {
    const project = make('user {')
    expect(project.diagnostics).toHaveLength(1)
    expect(project.workspace.resources.all).toHaveLength(0)
  })
  it('stores every change and notifies once per change', () => {
    const project = make('')
    let calls = 0
    project.subscribe(() => calls++)
    project.setText(project.active.id, 'user A')
    project.setText(project.active.id, 'user A')
    expect(calls).toBe(1)
    expect(saved.at(-1)!.map((f) => f.text)).toEqual(['user A'])
  })
  it('adds, renames and removes files, keeping one and opening a neighbour of the removed one', () => {
    const project = make('user A')
    project.addFile('more.flow')
    expect(project.active.name).toBe('more.flow')
    project.setText(project.active.id, 'diagram Main { use A }')
    const id = project.active.id
    project.renameFile(id, 'diagrams.flow')
    expect(project.active).toMatchObject({ id, name: 'diagrams.flow' })
    expect(() => project.addFile('F0.flow')).toThrow()
    project.removeFile(id)
    expect(project.files.map((f) => f.name)).toEqual(['f0.flow'])
    expect(project.active.name).toBe('f0.flow')
    project.removeFile(project.active.id)
    expect(project.files).toHaveLength(1)
  })
  it('replaces every file, keeping the id of a file whose name stays', () => {
    const project = make('user A', 'user B')
    const kept = project.files[1].id
    project.replace([{ name: 'new.flow', text: 'user C' }, { name: 'f1.flow', text: 'user D' }])
    expect(project.files.map((f) => f.name)).toEqual(['new.flow', 'f1.flow'])
    expect(project.files[1].id).toBe(kept)
    expect(project.active.name).toBe('new.flow')
    expect(project.workspace.resources.all.map((r) => r.name)).toEqual(['C', 'D'])
  })
  it('lets a Navigator keep its place across edits and fall back to the nearest level when it is gone', () => {
    const text = 'component Outer { inside { use Inner } }\ncomponent Inner { inside { box b } }\ndiagram Main { use Outer }'
    const project = make(text)
    const id = project.active.id
    const navigator = new Navigator(project)
    project.onSwap(() => navigator.reconcile())
    navigator.open('place:diagram:Main/Outer')
    navigator.open('place:inside:Outer/Inner')
    project.setText(id, text + '\nuser Extra')
    expect(navigator.path).toHaveLength(2)
    expect(navigator.current.shapes.map((s) => s.name)).toEqual(['b'])
    project.setText(id, 'component Outer { inside { box c } }\ndiagram Main { use Outer }')
    expect(navigator.path).toEqual(['place:diagram:Main/Outer'])
    project.setText(id, 'user Only')
    expect(navigator.path).toEqual([])
  })
})
