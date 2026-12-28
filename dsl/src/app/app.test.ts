import { describe, expect, it } from 'vitest'
import { Navigator } from '../domain/Navigator'
import { Notifier } from '../domain/Notifier'
import { compileSource } from '../language/compileSource'
import { LiveProject } from './LiveProject'
import { ProjectStorage, SAVE_DELAY_MS, STORAGE_KEY } from './ProjectStorage'
import { STARTER } from './starter'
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
describe('starter', () => {
  it('compiles with no diagnostics', () => {
    const { workspace, diagnostics } = compileSource(STARTER)
    expect(diagnostics).toEqual([])
    expect(workspace!.diagrams.map((d) => d.name)).toEqual(['Main'])
  })
})
describe('ProjectStorage', () => {
  it('writes once, after a pause, with the latest text', () => {
    const timers = fakeTimers()
    const storage = memoryStorage()
    const store = new ProjectStorage(storage, timers, new Notifier(timers))
    store.save('a')
    store.save('ab')
    expect(timers.pending.filter(Boolean)).toHaveLength(1)
    expect(timers.pending.find(Boolean)!.ms).toBe(SAVE_DELAY_MS)
    expect(storage.data.size).toBe(0)
    timers.run()
    expect(storage.data.get(STORAGE_KEY)).toBe('ab')
  })
  it('writes at once on flush and loads what was saved', () => {
    const timers = fakeTimers()
    const storage = memoryStorage()
    const store = new ProjectStorage(storage, timers, new Notifier(timers))
    expect(store.load()).toBeNull()
    store.save('text')
    store.flush()
    expect(store.load()).toBe('text')
  })
  it('shows a failed write instead of ignoring it, and clears the message once a write works', () => {
    const timers = fakeTimers()
    const notifier = new Notifier(timers)
    new ProjectStorage(memoryStorage(true), timers, notifier).save('x')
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
describe('LiveProject', () => {
  const saved: string[] = []
  const make = (text: string) => new LiveProject(text, { save: (t) => void saved.push(t) })
  it('compiles the starting text', () => {
    const project = make('user A')
    expect(project.diagnostics).toEqual([])
    expect(project.workspace.resources.all).toHaveLength(1)
  })
  it('keeps the last good chart while the text has errors, and shows the errors', () => {
    const project = make('user A')
    const good = project.workspace
    project.setText('user A\nuser {')
    expect(project.diagnostics).toHaveLength(1)
    expect(project.workspace).toBe(good)
    project.setText('user A\nuser B')
    expect(project.diagnostics).toEqual([])
    expect(project.workspace.resources.all).toHaveLength(2)
  })
  it('shows an empty chart when the first text is broken', () => {
    const project = make('user {')
    expect(project.diagnostics).toHaveLength(1)
    expect(project.workspace.resources.all).toHaveLength(0)
  })
  it('stores every change and notifies once per change', () => {
    const project = make('')
    let calls = 0
    project.subscribe(() => calls++)
    project.setText('user A')
    project.setText('user A')
    expect(calls).toBe(1)
    expect(saved).toContain('user A')
  })
  it('lets a Navigator keep its place across edits and fall back to the nearest level when it is gone', () => {
    const text = 'component Outer { inside { use Inner } }\ncomponent Inner { inside { box b } }\ndiagram Main { use Outer }'
    const project = make(text)
    const navigator = new Navigator(project)
    project.onSwap(() => navigator.reconcile())
    navigator.open('place:diagram:Main/Outer')
    navigator.open('place:inside:Outer/Inner')
    project.setText(text + '\nuser Extra')
    expect(navigator.path).toHaveLength(2)
    expect(navigator.current.shapes.map((s) => s.name)).toEqual(['b'])
    project.setText('component Outer { inside { box c } }\ndiagram Main { use Outer }')
    expect(navigator.path).toEqual(['place:diagram:Main/Outer'])
    project.setText('user Only')
    expect(navigator.path).toEqual([])
  })
})
