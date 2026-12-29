import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { Breadcrumb } from './view/Breadcrumb'
import { CanvasView } from './view/CanvasView'
import { ConfirmDialog } from './view/ConfirmDialog'
import { DeleteFlow } from './view/DeleteFlow'
import { DiagramTabs } from './view/DiagramTabs'
import { ProjectControls } from './view/ProjectControls'
import { LevelControls } from './view/LevelControls'
import { HistoryControls } from './view/HistoryControls'
import { PlacementFinder } from './view/PlacementFinder'
import { ResourcesMenu } from './view/ResourcesMenu'
import { AnnotationPanel } from './view/AnnotationPanel'
import { PopoverMenu } from './view/PopoverMenu'
import { Sidebar } from './view/Sidebar'
import { locatePlacements } from './domain/PlacementLocator'
import { DropdownMenu } from './view/DropdownMenu'
import { EnvironmentVariablesDialog } from './view/EnvironmentVariablesDialog'
import { ExceptionsDialog } from './view/ExceptionsDialog'
import { LogChannelsDialog } from './view/LogChannelsDialog'
import { TypesDialog } from './view/TypesDialog'
import { ViewSelector } from './view/ViewSelector'
import { NotificationBar } from './view/NotificationBar'
import { useApp } from './view/AppProvider'
import { useStore } from './view/useStore'

const MIN_WIDTH = 240
const MAX_WIDTH = 720

const clampWidth = (w: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, w))

export default function App() {
  return (
    <ReactFlowProvider>
      <Layout />
    </ReactFlowProvider>
  )
}

function Layout() {
  const { workspace, navigator, views, history } = useApp()
  useStore(workspace)
  useStore(navigator)
  useStore(views)
  // One instance: the Delete key, the Inspector and ConfirmDialog must share the pending confirmation.
  const [deleteFlow] = useState(() => new DeleteFlow(workspace, (fn) => {
    history.beginGroup()
    try {
      fn()
    } finally {
      history.endGroup()
    }
  }))
  const [typesOpen, setTypesOpen] = useState(false)
  const [exceptionsOpen, setExceptionsOpen] = useState(false)
  const [logChannelsOpen, setLogChannelsOpen] = useState(false)
  const [environmentVariablesOpen, setEnvironmentVariablesOpen] = useState(false)
  const [selection, setSelection] = useState<{ diagramId: string; id: string } | null>(null)

  const [sidebarWidth, setSidebarWidth] = useState(300)
  // The sidebar sits on the right, so dragging left (smaller x) widens it.
  const drag = useRef<{ x: number; width: number } | null>(null)
  const startResize = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = { x: e.clientX, width: sidebarWidth }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const moveResize = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current) setSidebarWidth(clampWidth(drag.current.width + drag.current.x - e.clientX))
  }
  const endResize = () => {
    drag.current = null
  }
  const resizeByKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    setSidebarWidth((w) => clampWidth(w + (e.key === 'ArrowLeft' ? 16 : -16)))
  }
  // `nonce` remounts the bar on every start, so its Next button takes focus again.
  const [find, setFind] = useState<{ resourceId: string; index: number; nonce: number } | null>(null)
  const [reveal, setReveal] = useState<string | null>(null)
  const showPlacement = (resourceId: string, index: number, nonce: number) => {
    const locations = locatePlacements(workspace, resourceId)
    if (locations.length === 0) return
    const i = (index + locations.length) % locations.length
    const { rootId, path, placementId } = locations[i]
    navigator.goTo(rootId, path)
    setReveal(placementId)
    setFind({ resourceId, index: i, nonce })
  }
  const startFind = (resourceId: string) => {
    const here = locatePlacements(workspace, resourceId).findIndex(
      (l) => l.rootId === navigator.root.id && l.path.join() === navigator.path.join(),
    )
    showPlacement(resourceId, Math.max(here, 0), (find?.nonce ?? 0) + 1)
  }
  const findLocations = find ? locatePlacements(workspace, find.resourceId) : []
  const findResource = find && workspace.resources.get(find.resourceId)
  // The last Placement can be deleted while the bar is open.
  if (find && (!findResource || findLocations.length === 0)) setFind(null)
  const diagram = navigator.current
  // Resolve the live item every render; a stale id (deleted item, other Level) means no selection.
  const live = selection?.diagramId === diagram.id ? selection : undefined
  const selected = live ? (diagram.placement(live.id) ?? diagram.shape(live.id)) : undefined
  if (selection && !selected) setSelection(null)

  return (
    <div className="app">
      <header className="app-header">
        <ProjectControls />
        <LevelControls />
        <HistoryControls />
        <ViewSelector />
        <ResourcesMenu onFind={startFind} />
        <PopoverMenu label="Annotations">
          <AnnotationPanel
            onReveal={({ rootId, path, placementId }) => {
              navigator.goTo(rootId, path)
              setReveal(placementId)
            }}
          />
        </PopoverMenu>
        <DropdownMenu
          label="Catalogs"
          align="right"
          items={[
            { label: 'Types', onSelect: () => setTypesOpen(true) },
            { label: 'Exceptions', onSelect: () => setExceptionsOpen(true) },
            { label: 'Log Channels', onSelect: () => setLogChannelsOpen(true) },
            { label: 'Environment Variables', onSelect: () => setEnvironmentVariablesOpen(true) },
          ]}
        />
      </header>
      <DiagramTabs />
      <NotificationBar />
      <main className="app-main">
        <div className="app-canvas">
          <CanvasView
            deleteFlow={deleteFlow}
            reveal={reveal}
            onRevealed={() => setReveal(null)}
            onFind={startFind}
            // Links carry only a label, edited on the canvas, so only Placements and Shapes get an Inspector.
            onSelectionChange={(s) => setSelection(s && s.kind !== 'link' ? { diagramId: navigator.current.id, id: s.id } : null)}
          />
          {find && findResource && findLocations.length > 0 && (
            <PlacementFinder
              key={find.nonce}
              resource={findResource}
              index={Math.min(find.index, findLocations.length - 1)}
              count={findLocations.length}
              onStep={(delta) => showPlacement(find.resourceId, find.index + delta, find.nonce)}
              onClose={() => {
                setFind(null)
                setReveal(null)
              }}
            />
          )}
        </div>
        <div
          className="sidebar-handle"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          aria-valuemin={MIN_WIDTH}
          aria-valuemax={MAX_WIDTH}
          aria-valuenow={sidebarWidth}
          tabIndex={0}
          onPointerDown={startResize}
          onPointerMove={moveResize}
          onPointerUp={endResize}
          onPointerCancel={endResize}
          onKeyDown={resizeByKey}
        />
        <Sidebar item={selected} diagram={diagram} deleteFlow={deleteFlow} width={sidebarWidth} />
      </main>
      <footer className="app-footer">
        {views.readOnly && (
          <span className="view-mode-badge" title="Part of the diagram is hidden, so nothing can be edited. Turn every View option back on to edit.">
            View Mode
          </span>
        )}
        <Breadcrumb />
      </footer>
      <ConfirmDialog deleteFlow={deleteFlow} />
      {typesOpen && <TypesDialog onClose={() => setTypesOpen(false)} />}
      {exceptionsOpen && <ExceptionsDialog onClose={() => setExceptionsOpen(false)} />}
      {logChannelsOpen && <LogChannelsDialog onClose={() => setLogChannelsOpen(false)} />}
      {environmentVariablesOpen && <EnvironmentVariablesDialog onClose={() => setEnvironmentVariablesOpen(false)} />}
    </div>
  )
}
