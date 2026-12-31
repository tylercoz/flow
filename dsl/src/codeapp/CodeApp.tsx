import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CodeChart } from '../codechart/CodeChart'
import { mergeCompilerFacts } from '../compilerfacts/mergeCompilerFacts'
import { cargoVersion, parseSidecar, sidecarMismatch, type Sidecar } from '../compilerfacts/sidecar'
import type { FactList } from '../facts/types'
import { DEFAULT_HIDE_SETTINGS, type HideSettings } from '../hiding/applyHiding'
import { printFactList } from '../printer/printFactList'
import { fromDirectory, fromInput, readCrateFiles, type PickedFile } from './crateFiles'
import { parseInWorker } from './parseInWorker'
import { missingCargo, workspaceNotice } from './workspaceNotice'
import { restoreSettings } from './restoreSettings'
import { TextLines } from './TextLines'
import { IndexedDbSourceStore, type SourceStore } from './sourceStore'
import './codeapp.css'

declare global {
  interface Window { showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle> }
}

export interface CodeAppProps {
  store?: SourceStore
  parse?: (files: Record<string, string>) => Promise<FactList>
}

// Lets the browser draw the status text before a long step starts.
const nextPaint = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

export default function CodeApp({ store: given, parse = parseInWorker }: CodeAppProps) {
  const store = useMemo(() => given ?? new IndexedDbSourceStore(), [given])
  const [facts, setFacts] = useState<FactList | null>(null)
  const [settings, setSettings] = useState<HideSettings>(DEFAULT_HIDE_SETTINGS)
  const [error, setError] = useState<string | null>(null)
  const [stage, setStage] = useState<string | null>(null)
  const [cargoToml, setCargoToml] = useState<string | undefined>()
  const [sidecar, setSidecar] = useState<Sidecar | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const factsInput = useRef<HTMLInputElement>(null)

  // `restore`: a reload brings back the saved settings (opened level included); a newly picked folder starts fresh.
  const show = useCallback(async (files: Record<string, string>, restore: boolean) => {
    setStage('Parsing files…')
    try {
      await nextPaint()
      const list = await parse(files)
      setSettings(restore ? restoreSettings(list, await store.loadSettings()) : DEFAULT_HIDE_SETTINGS)
      setFacts(list)
      setSidecar(restore ? await store.loadFacts() : null)
      setCargoToml(files['Cargo.toml'])
      setError(null)
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
    } finally {
      setStage(null)
    }
  }, [parse, store])

  // Restore the last crate from the stored sources, not from stored facts: the parser is the single source of truth.
  useEffect(() => {
    void store.load().then((files) => (files ? show(files, true) : undefined)).catch((e) => setError(String(e)))
  }, [store, show])

  const changeSettings = (s: HideSettings) => {
    setSettings(s)
    store.saveSettings(s).catch((e) => setError(`Settings not saved: ${String(e)}`))
  }

  const open = async (picked: PickedFile[], rootIsIncluded: boolean) => {
    try {
      setStage('Reading files…')
      await nextPaint()
      const files = await readCrateFiles(picked, rootIsIncluded)
      if (!files['Cargo.toml'] && !Object.keys(files).length) { setError('No Cargo.toml or .rs files in that folder'); return }
      await store.save(files)
      await show(files, false)
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
    }
  }

  const pick = async () => {
    if (!window.showDirectoryPicker) { input.current?.click(); return }
    try {
      await open(await fromDirectory(await window.showDirectoryPicker()), false)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(String(e))
    }
  }

  const loadSidecar = async (file: File) => {
    const parsed = parseSidecar(await file.text())
    const why = typeof parsed === 'string' ? parsed : facts ? sidecarMismatch(parsed, facts.root, cargoVersion(cargoToml)) : 'Open a Rust folder first'
    if (why || typeof parsed === 'string') { setError(why); return }
    setError(null)
    setSidecar(parsed)
    store.saveFacts(parsed).catch((e) => setError(`Compiler facts not saved: ${String(e)}`))
  }

  const removeSidecar = () => {
    setSidecar(null)
    store.saveFacts(null).catch((e) => setError(String(e)))
  }

  const clear = async () => {
    await store.clear()
    setSidecar(null)
    setFacts(null)
    setSettings(DEFAULT_HIDE_SETTINGS)
    setError(null)
  }

  // The parsed list stays as read; compiler facts are applied on top, so removing them restores it.
  const merged = useMemo(() => (facts && sidecar ? mergeCompilerFacts(facts, sidecar) : null), [facts, sidecar])
  const shown = merged?.list ?? facts

  // Printing thousands of nodes blocks the page, so the chart gets its turn first.
  const [text, setText] = useState('')
  useEffect(() => {
    if (!shown) return
    const id = setTimeout(() => setText(printFactList(shown)), 50)
    return () => clearTimeout(id)
  }, [shown])
  const notice = useMemo(() => (facts ? workspaceNotice(facts, cargoToml) : null), [facts, cargoToml])
  const noCargo = useMemo(() => (facts ? missingCargo(facts) : null), [facts])

  return (
    <div className="ca-root">
      <header className="ca-bar">
        <button type="button" onClick={() => void pick()}>Open Rust folder</button>
        <button type="button" onClick={() => void clear()}>New project</button>
        {/* Also the entry the browser tests use: a picker dialog cannot be driven. */}
        <input ref={input} type="file" aria-label="Rust folder" className="ca-input" multiple {...{ webkitdirectory: '' }}
          onChange={(e) => { if (e.target.files?.length) void open(fromInput(e.target.files), true); e.target.value = '' }} />
        {facts && !notice && <button type="button" onClick={() => factsInput.current?.click()}>Load compiler facts</button>}
        {sidecar && <button type="button" onClick={removeSidecar}>Remove compiler facts</button>}
        <input ref={factsInput} type="file" aria-label="Compiler facts file" className="ca-input" accept=".flowfacts.json,.json"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void loadSidecar(f); e.target.value = '' }} />
        {stage && <span role="status">{stage}</span>}
        {merged && <span role="status" aria-label="Compiler facts">Compiler facts: {merged.stats.added + merged.stats.upgraded} proven added, {merged.stats.dropped} approximate dropped, {merged.stats.unknown} unknown</span>}
        {facts && <strong>{facts.root}</strong>}
      </header>
      {error && <div role="alert" className="ca-error">{error}</div>}
      {noCargo && <div role="alert" className="ca-error">{noCargo}</div>}
      <div className="ca-body">
        <section className="ca-chart" aria-label="Chart">
          {notice ? (
            <div role="alert" className="ca-workspace">
              <strong>{notice.title}</strong>
              {notice.members.length > 0 && <><p>Member crate folders:</p><ul>{notice.members.map((m) => <li key={m}><code>{m}</code></li>)}</ul></>}
              <p>{notice.advice}</p>
            </div>
          ) : facts ? <CodeChart factList={shown ?? facts} settings={settings} onSettingsChange={changeSettings} /> : <p className="ca-empty">{stage ?? 'Open a Rust folder (the one with Cargo.toml).'}</p>}
        </section>
        {facts && (
          <aside className="ca-side">
            <section aria-label="Problems">
              <strong>Problems ({facts.problems.length})</strong>
              <ul className="ca-problems">
                {facts.problems.map((p, i) => <li key={i}>{p.file}{p.line ? `:${p.line}` : ''} {p.message}</li>)}
              </ul>
            </section>
            <section className="ca-text-wrap" aria-label="DSL text">
              <strong>DSL text (read-only)</strong>
              <TextLines text={text} label="Generated DSL text" />
            </section>
          </aside>
        )}
      </div>
    </div>
  )
}
