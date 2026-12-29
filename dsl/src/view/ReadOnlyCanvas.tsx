import { Background, ReactFlow, ReactFlowProvider, useNodesState, useReactFlow, type Node, type OnNodesChange } from '@xyflow/react'
import { useEffect, useMemo, useState } from 'react'
import { useApp } from './AppProvider'
import { toEdges, toNodes } from './DiagramProjector'
import { LinkEdge } from './LinkEdge'
import { PlacementNode } from './PlacementNode'
import { PortNode } from './PortNode'
import { ResourceInfoPanel } from './ResourceInfoPanel'
import { ShapeNode } from './ShapeNode'
import { useStore } from './useStore'
const nodeTypes = { placement: PlacementNode, shape: ShapeNode, port: PortNode }
const edgeTypes = { link: LinkEdge }
const FIT = { padding: 0.2, duration: 200 }
const INFO_DELAY_MS = 300
// The diagram on screen. The text is the only editor, so nothing here can be moved, connected or deleted; the user can
// look around, select, and open a component.
export function ReadOnlyCanvas() {
  const { project, navigator } = useApp()
  useStore(project)
  useStore(navigator)
  // Keyed by diagram, so each level starts with fresh canvas state and its own saved view.
  return (
    <ReactFlowProvider key={navigator.current.id}>
      <Canvas />
    </ReactFlowProvider>
  )
}
function Canvas() {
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
  const onChanges: OnNodesChange<Node> = (changes) => {
    for (const c of changes.toArray()) if (c.type === 'dimensions' && c.dimensions) sizes.report(c.id, c.dimensions)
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
      {shownId && <ResourceInfoPanel nodeId={shownId} portNodeId={nodes.find((n) => n.id === shownId)?.data.portNodeId as string | undefined} onClose={() => setNodes((all) => all.map((n) => ({ ...n, selected: false })))} />}
    </div>
  )
}
