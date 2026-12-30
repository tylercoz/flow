import { lazy, Suspense, useEffect, useState } from 'react'
import { BackButton } from './view/BackButton'
import type { CatalogState } from './view/CatalogPanel'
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
  const [chartOnly, setChartOnly] = useState(false)
  const [catalog, setCatalog] = useState<CatalogState | null>(null)
  useEffect(() => {
    if (!chartOnly) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setChartOnly(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [chartOnly])
  return (
    <div className="app">
      <header className="app-header">
        <h1 className="app-title">Flow DSL</h1>
        <ProjectBar />
      </header>
      {/* The editor is hidden, not unmounted, so its text, cursor and undo history survive. */}
      <main className={`app-main${chartOnly ? ' chart-only' : ''}`}>
        <section className="editor-pane" aria-label="Text">
          <FileTabs />
          <Suspense fallback={<div className="editor-host editor-loading">Loading editorâ€¦</div>}>
            <EditorPane />
          </Suspense>
          <DiagnosticsPanel />
        </section>
        <section className="chart-pane" aria-label="Chart">
          <DiagramTabs />
          <ReadOnlyCanvas catalog={catalog} onCatalog={setCatalog} />
          <footer className="app-footer">
            <BackButton />
            <Breadcrumb />
            <button type="button" className="catalog-toggle" aria-pressed={catalog !== null} onClick={() => setCatalog(catalog ? null : {})}>
              Types
            </button>
            <button type="button" className="fullscreen-toggle" aria-pressed={chartOnly} onClick={() => setChartOnly(!chartOnly)}>
              {chartOnly ? 'Show text' : 'Full screen'}
            </button>
          </footer>
        </section>
      </main>
      <NotificationBar />
    </div>
  )
}
