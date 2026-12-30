import { Background, ReactFlow, ReactFlowProvider, useNodesState, useReactFlow, type Node, type OnNodesChange } from '@xyflow/react'
import { useEffect, useMemo, useState } from 'react'
import { useApp } from './AppProvider'
import { toEdges, toNodes } from './DiagramProjector'
import { LinkEdge } from './LinkEdge'
import { CatalogPanel, type CatalogState } from './CatalogPanel'
import { PlacementNode } from './PlacementNode'
import { PortNode } from './PortNode'
import type { HandleSpot } from '../layout/NodeSizes'
import { ResourceInfoPanel } from './ResourceInfoPanel'
import { ShapeNode } from './ShapeNode'
import { useStore } from './useStore'
const nodeTypes = { placement: PlacementNode, shape: ShapeNode, port: PortNode }
const edgeTypes = { link: LinkEdge }
const FIT = { padding: 0.2, duration: 200 }
const INFO_DELAY_MS = 300
// The diagram on screen. The text is the only editor, so nothing here can be moved, connected or deleted; the user can
// look around, select, and open a component.
type CatalogProps = { catalog: CatalogState | null; onCatalog: (c: CatalogState | null) => void }
export function ReadOnlyCanvas(props: CatalogProps) {
  const { project, navigator } = useApp()
  useStore(project)
  useStore(navigator)
  // Keyed by diagram, so each level starts with fresh canvas state and its own saved view.
  return (
    <ReactFlowProvider key={navigator.current.id}>
      <Canvas {...props} />
    </ReactFlowProvider>
  )
}
const HANDLE_SIDES = ['left', 'right', 'top', 'bottom'] as const
// Where each handle of a rendered node sits, in diagram units, so layout can route links to the rows they are drawn on.
// The node's on-screen width over its own width undoes the zoom.
function handleSpots(nodeId: string, width: number): HandleSpot[] {
  const el = document.querySelector(`.react-flow__node[data-id="${CSS.escape(nodeId)}"]`)
  if (!el || !width) return []
  const box = el.getBoundingClientRect()
  const scale = box.width / width
  return [...el.querySelectorAll<HTMLElement>('.react-flow__handle')].flatMap((h) => {
    const side = HANDLE_SIDES.find((s) => h.classList.contains(`react-flow__handle-${s}`))
    const id = h.dataset.handleid
    if (!side || !id) return []
    const r = h.getBoundingClientRect()
    return [{ id, type: h.classList.contains('source') ? 'source' : 'target', side, x: (r.x + r.width / 2 - box.x) / scale, y: (r.y + r.height / 2 - box.y) / scale } as const]
  })
}
function Canvas({ catalog, onCatalog }: CatalogProps) {
  const { project, navigator, layout, sizes, viewports } = useApp()
  useStore(layout)
  const diagram = navigator.current
  const owner = navigator.currentComponent
  const result = layout.resultFor(diagram.id)
  const { fitView } = useReactFlow()
  // A new text gives new Diagram objects, so this runs on every edit; the first run opens a level without waiting.
  useEffect(() => {
    layout.request({ diagram, owner }, !layout.resultFor(diagram.id))
    // A node whose size was just measured may need more room than the layout assumed.
    return sizes.subscribe(() => layout.request({ diagram, owner }))
  }, [diagram, owner, layout, sizes])
  const base = useMemo(() => toNodes(diagram, owner, result), [diagram, owner, result])
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(base)
  // React Flow hides a node until it is measured, so the measurement and selection are carried over to the new nodes.
  // Only a node that was already laid out glides to its new place; a new one appears where it belongs.
  useEffect(() => {
    setNodes((previous) =>
      base.map((n) => {
        const old = previous.find((p) => p.id === n.id)
        if (!old) return n
        return { ...n, measured: old.measured, selected: old.selected, className: n.className ?? (old.className === 'unplaced' ? undefined : 'placed') }
      }),
    )
  }, [base, setNodes])
  // Keeps the chart framed until the user pans or zooms; after that the view stays where they put it.
  useEffect(() => {
    if (!result || viewports.get(diagram.id)) return
    const timer = setTimeout(() => void fitView(FIT), 100)
    return () => clearTimeout(timer)
  }, [result, diagram.id, viewports, fitView])
  const edges = useMemo(() => toEdges(diagram, owner, result), [diagram, owner, result])
  // React Flow marks the clicked node selected and clears it on a click elsewhere, so the panel follows that.
  const selectedId = nodes.find((n) => n.selected)?.id ?? null
  // A double-click opens a component. The panel waits out the second click, because narrowing the chart between the two clicks
  // can move the node from under the pointer.
  const [shownId, setShownId] = useState<string | null>(null)
  useEffect(() => {
    if (!selectedId) return
    const timer = setTimeout(() => setShownId(selectedId), INFO_DELAY_MS)
    return () => {
      clearTimeout(timer)
      setShownId(null)
    }
  }, [selectedId])
  // Only one side panel is shown at a time: opening the types clears the selection, and selecting a node closes them.
  useEffect(() => {
    if (catalog) setNodes((all) => all.map((n) => (n.selected ? { ...n, selected: false } : n)))
  }, [catalog, setNodes])
  useEffect(() => {
    if (selectedId) onCatalog(null)
  }, [selectedId, onCatalog])
  const onChanges: OnNodesChange<Node> = (changes) => {
    for (const c of changes.toArray()) if (c.type === 'dimensions' && c.dimensions) sizes.report(c.id, c.dimensions, handleSpots(c.id, c.dimensions.width))
    onNodesChange(changes)
  }
  return (
    <div className="chart-body">
      <div className="app-canvas">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onChanges}
          nodesDraggable={false}
          nodesConnectable={false}
          deleteKeyCode={null}
          // A double-click opens a component; with the default it would zoom, and the zoom handler swallows the event first.
          zoomOnDoubleClick={false}
          minZoom={0.1}
          defaultViewport={viewports.get(diagram.id)}
          // An event means the user moved the view; a programmatic fit passes none and must not stop later fits.
          onMoveEnd={(event, viewport) => event && viewports.set(diagram.id, viewport)}
          onNodeDoubleClick={(_, node) => {
            if (diagram.resourceOf(node.id)?.definition) navigator.open(node.id)
          }}
        >
          <Background />
        </ReactFlow>
        {project.diagnostics.some((d) => d.severity === 'error') && <div className="stale-badge">Showing the last chart without errors</div>}
      </div>
      {catalog && <CatalogPanel key={catalog.focus ?? ''} focus={catalog.focus} onClose={() => onCatalog(null)} />}
      {shownId && !catalog && <ResourceInfoPanel onCatalog={(focus) => onCatalog({ focus })} nodeId={shownId} portNodeId={nodes.find((n) => n.id === shownId)?.data.portNodeId as string | undefined} onClose={() => setNodes((all) => all.map((n) => ({ ...n, selected: false })))} />}
    </div>
  )
}
