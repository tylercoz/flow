import { lazy, Suspense } from 'react'
import { Breadcrumb } from './view/Breadcrumb'
import { DiagnosticsPanel } from './view/DiagnosticsPanel'
import { DiagramTabs } from './view/DiagramTabs'
import { FileTabs } from './view/FileTabs'
import { NotificationBar } from './view/NotificationBar'
import { ProjectBar } from './view/ProjectBar'
import { ReadOnlyCanvas } from './view/ReadOnlyCanvas'
// Monaco is several megabytes, so the chart can show before the editor has loaded.
const EditorPane = lazy(() => import('./view/EditorPane'))
export default function App() {
  return (
    <div className="app">
      <header className="app-header">
        <h1 className="app-title">Flow DSL</h1>
        <ProjectBar />
      </header>
      <main className="app-main">
        <section className="editor-pane" aria-label="Text">
          <FileTabs />
          <Suspense fallback={<div className="editor-host editor-loading">Loading editor…</div>}>
            <EditorPane />
          </Suspense>
          <DiagnosticsPanel />
        </section>
        <section className="chart-pane" aria-label="Chart">
          <DiagramTabs />
          <ReadOnlyCanvas />
          <footer className="app-footer">
            <Breadcrumb />
          </footer>
        </section>
      </main>
      <NotificationBar />
    </div>
  )
}
