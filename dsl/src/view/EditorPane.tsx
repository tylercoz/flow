import * as monaco from 'monaco-editor/editor/editor.api'
// The editor's features (find, folding, suggestions, ...) are separate modules; the full entry point would also bundle
// every language Flow does not use.
import 'monaco-editor/features/register.all'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import { useEffect, useRef } from 'react'
import { useApp } from './AppProvider'
import { LANGUAGE_ID, registerFlowLanguage } from './FlowLanguage'
import { toMarkers } from './MarkerAdapter'
import { useStore } from './useStore'
// Only the base worker is needed: the language has no worker-based features. Bundled, so the editor works offline.
;(self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = { getWorker: () => new EditorWorker() }
const MARKER_OWNER = 'flow'
const darkTheme = () => (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'vs-dark' : 'vs')
// The text editor. It is the only way to change the project: every edit goes to the LiveProject, and text that the
// project changes itself (Import, New) is written back into the editor.
export default function EditorPane() {
  const { project, editor: bridge } = useApp()
  useStore(project)
  const host = useRef<HTMLDivElement>(null)
  const instance = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  useEffect(() => {
    registerFlowLanguage(monaco)
    const editor = monaco.editor.create(host.current!, {
      value: project.text,
      language: LANGUAGE_ID,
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
    const onChange = editor.onDidChangeModelContent(() => project.setText(editor.getValue()))
    const detach = bridge.attach((range) => {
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
      onChange.dispose()
      editor.dispose()
      instance.current = null
    }
  }, [project, bridge])
  // Text the project replaced (Import, New project). An edit in the editor already matches, so nothing is written back.
  const text = project.text
  useEffect(() => {
    const editor = instance.current
    const model = editor?.getModel()
    if (!editor || !model || model.getValue() === text) return
    // An edit, not setValue, so the replaced text stays one Undo away.
    editor.pushUndoStop()
    editor.executeEdits('project', [{ range: model.getFullModelRange(), text }])
    editor.pushUndoStop()
  }, [text])
  const version = project.getVersion()
  useEffect(() => {
    const model = instance.current?.getModel()
    if (model) monaco.editor.setModelMarkers(model, MARKER_OWNER, toMarkers(project.diagnostics))
  }, [version, project])
  return <div ref={host} className="editor-host" />
}
