import * as monaco from 'monaco-editor/editor/editor.api'
// The editor's features (find, folding, suggestions, ...) are separate modules; the full entry point would also bundle
// every language Flow does not use.
import 'monaco-editor/features/register.all'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import { useEffect, useRef } from 'react'
import type { LiveProject } from '../app/LiveProject'
import { useApp } from './AppProvider'
import { LANGUAGE_ID, registerFlowLanguage } from './FlowLanguage'
import { toMarkers } from './MarkerAdapter'
import { useStore } from './useStore'
// Only the base worker is needed: the language has no worker-based features. Bundled, so the editor works offline.
;(self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = { getWorker: () => new EditorWorker() }
const MARKER_OWNER = 'flow'
const darkTheme = () => (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'vs-dark' : 'vs')
// One Monaco model per project file, so each keeps its own undo history, and the scroll and cursor it had when another
// file was opened.
type OpenFile = { model: monaco.editor.ITextModel; view: monaco.editor.ICodeEditorViewState | null; listener: monaco.IDisposable }
// The text editor. It is the only way to change the project: every edit goes to the LiveProject, and text that the
// project changes itself (Import, New) is written back into the editor.
export default function EditorPane() {
  const { project, editor: bridge } = useApp()
  useStore(project)
  const host = useRef<HTMLDivElement>(null)
  const instance = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const open = useRef(new Map<string, OpenFile>())
  useEffect(() => {
    registerFlowLanguage(monaco)
    const files = open.current
    const editor = monaco.editor.create(host.current!, {
      model: null,
      theme: darkTheme(),
      automaticLayout: true,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      tabSize: 2,
      fontSize: 13,
      fontFamily: "'Roboto Mono Variable', ui-monospace, Menlo, monospace",
      ariaLabel: 'Flow DSL text',
    })
    instance.current = editor
    sync(project, editor, files)
    const detach = bridge.attach((range) => {
      const file = project.files.find((f) => f.name === range.file)
      // Opened here rather than on the project's notice, so the cursor moves in the file it belongs to.
      if (file) {
        project.setActive(file.id)
        sync(project, editor, files)
      }
      editor.setPosition({ lineNumber: range.line, column: range.column })
      editor.revealLineInCenterIfOutsideViewport(range.line)
      editor.focus()
    })
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onTheme = () => monaco.editor.setTheme(darkTheme())
    media.addEventListener('change', onTheme)
    return () => {
      media.removeEventListener('change', onTheme)
      detach()
      editor.dispose()
      for (const f of files.values()) {
        f.listener.dispose()
        f.model.dispose()
      }
      files.clear()
      instance.current = null
    }
  }, [project, bridge])
  const version = project.getVersion()
  useEffect(() => {
    if (instance.current) sync(project, instance.current, open.current)
  }, [version, project])
  return <div ref={host} className="editor-host" />
}
// Brings the editor in line with the project: a model for each file and none for a removed one, text the project
// replaced (Import, New) written in, the open file shown, and each file's markers.
function sync(project: LiveProject, editor: monaco.editor.IStandaloneCodeEditor, files: Map<string, OpenFile>): void {
  const ids = new Set(project.files.map((f) => f.id))
  for (const [id, f] of files) {
    if (ids.has(id)) continue
    f.listener.dispose()
    f.model.dispose()
    files.delete(id)
  }
  for (const file of project.files) {
    let open = files.get(file.id)
    if (!open) {
      const model = monaco.editor.createModel(file.text, LANGUAGE_ID, monaco.Uri.from({ scheme: 'inmemory', path: `/${file.id}` }))
      open = { model, view: null, listener: model.onDidChangeContent(() => project.setText(file.id, model.getValue())) }
      files.set(file.id, open)
    } else if (open.model.getValue() !== file.text) {
      // An edit, not setValue, so the replaced text stays one Undo away. An edit typed in the editor already matches.
      open.model.pushStackElement()
      open.model.pushEditOperations([], [{ range: open.model.getFullModelRange(), text: file.text }], () => null)
      open.model.pushStackElement()
    }
    const diagnostics = project.diagnostics.filter((d) => d.range.file === file.name)
    monaco.editor.setModelMarkers(open.model, MARKER_OWNER, toMarkers(diagnostics))
  }
  const active = files.get(project.active.id)!
  const current = editor.getModel()
  if (current === active.model) return
  const previous = [...files.values()].find((f) => f.model === current)
  if (previous) previous.view = editor.saveViewState()
  editor.setModel(active.model)
  if (active.view) editor.restoreViewState(active.view)
}
