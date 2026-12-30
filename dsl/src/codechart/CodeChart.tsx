import { Background, MiniMap, ReactFlow, ReactFlowProvider, useReactFlow, MarkerType, type Edge, type Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import { layoutLevel } from '../codelayout/layoutLevel'
import { capLevel, gridLayout, LAYOUT_TIMEOUT_MS, withTimeout } from '../codelayout/levelLimits'
import { levelOf } from '../codelayout/levelOf'
import { nodeSize } from '../codelayout/nodeSize'
import { visibleLinks } from '../codelayout/visibleLinks'
import type { ChartLayout, LevelInput, NodeSizeFn } from '../codelayout/types'
import type { FactList } from '../facts/types'
import { rustProfile } from '../facts/rustProfile'
import type { LanguageProfile } from '../facts/types'
import { applyHiding, DEFAULT_HIDE_SETTINGS, type HideSettings } from '../hiding/applyHiding'
import { canGoBack, canOpen, levelOwner, openLevel, parentLevel, setFocus, toggleCollapsed } from './chartLevel'
import { ChartEdgeView, type ChartEdgeData } from './ChartEdgeView'
import { ChartNode, type ChartNodeData } from './ChartNode'
import { HidingPanel } from './HidingPanel'
import { InfoPanel } from './InfoPanel'
import './codechart.css'

const nodeTypes = { chart: ChartNode }
const edgeTypes = { chart: ChartEdgeView }

// A big crate's chart is wider than the window. Below this zoom text is too small to read, so the view stops here
// (anchored at the top left) and the user pans instead of getting a thumbnail.
export const MIN_READABLE_ZOOM = 0.7
const FIT_PADDING = 24
const NARROW_CANVAS = 1000

export interface CodeChartProps {
  factList: FactList
  profile?: LanguageProfile
  /** Controlled settings; leave out and the chart keeps its own. */
  settings?: HideSettings
  onSettingsChange?: (s: HideSettings) => void
  /** Called when a node is clicked (the info panel opens on its own). */
  onSelect?: (id: string | null) => void
  /** Replaceable for tests. */
  layout?: (level: LevelInput, sizes: NodeSizeFn) => Promise<ChartLayout>
}

export function CodeChart(props: CodeChartProps) {
  return (
    <ReactFlowProvider>
      <Chart {...props} />
    </ReactFlowProvider>
  )
}

function Chart({ factList, profile = rustProfile, settings: controlled, onSettingsChange, onSelect, layout = layoutLevel }: CodeChartProps) {
  const [own, setOwn] = useState(DEFAULT_HIDE_SETTINGS)
  const settings = controlled ?? own
  const change = (s: HideSettings) => { setOwn(s); onSettingsChange?.(s) }
  const [selected, setSelected] = useState<string | null>(null)
  const [result, setResult] = useState<{ level: LevelInput; layout: ChartLayout } | null>(null)
  const [shownKinds, setShownKinds] = useState<string[]>([])
  const [sideOpen, setSideOpen] = useState(true)
  const [failure, setFailure] = useState<{ level: LevelInput; message: string } | null>(null)
  const [fits, setFits] = useState(true)
  const { fitView, setViewport } = useReactFlow()
  const canvas = useRef<HTMLDivElement>(null)

  const hidden = useMemo(() => applyHiding(factList, settings, profile), [factList, settings, profile])
  const owner = levelOwner(factList, settings)
  const level = useMemo(() => levelOf(hidden, owner?.id ?? factList.root), [hidden, owner, factList.root])
  // What is laid out: noisy link kinds stay out until the user asks, so the layout does not route around them.
  const drawn = useMemo(() => ({ nodes: level.nodes, links: visibleLinks(level.links, shownKinds) }), [level, shownKinds])
  const names = useMemo(() => new Map(factList.nodes.map((n) => [n.id, n.name])), [factList])
  const childCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const n of factList.nodes) if (n.parent !== null) counts.set(n.parent, (counts.get(n.parent) ?? 0) + 1)
    return counts
  }, [factList])

  const capped = useMemo(() => capLevel(drawn), [drawn])
  // A narrow canvas starts without the side panels so they do not cover the chart.
  useEffect(() => { if ((canvas.current?.clientWidth ?? NARROW_CANVAS) < NARROW_CANVAS) setSideOpen(false) }, [])
  useEffect(() => {
    let stale = false
    // Links dropped by the limits mean a plain grid: ELK has nothing to route.
    const run = capped.notice && capped.level.links.length === 0 ? Promise.resolve(gridLayout(capped.level, nodeSize)) : withTimeout(layout(capped.level, nodeSize), LAYOUT_TIMEOUT_MS)
    run.then((l) => { if (!stale) setResult({ level: drawn, layout: l }) }, (e: unknown) => { if (!stale) setFailure({ level: drawn, message: e instanceof Error ? e.message : String(e) }) })
    return () => { stale = true }
  }, [drawn, capped, layout])
  // Only draw a layout that belongs to the level on screen.
  const failureText = failure && failure.level === drawn ? failure.message : null
  const current = result && result.level === drawn ? result.layout : null
  useEffect(() => {
    if (!current) return
    const { clientWidth: width = 0, clientHeight: height = 0 } = canvas.current ?? {} // the canvas only; the side panels are outside it
    const fit = Math.min((width - 2 * FIT_PADDING) / current.width, (height - 2 * FIT_PADDING) / current.height)
    setFits(!(fit < MIN_READABLE_ZOOM))
    // Own viewport maths, not fitView: it needs no measured nodes, so nothing is clipped at the top edge on first draw.
    const zoom = fit > 0 ? Math.min(1, Math.max(fit, MIN_READABLE_ZOOM)) : 1
    const x = Math.max(FIT_PADDING, (width - current.width * zoom) / 2)
    const y = Math.max(FIT_PADDING, (height - current.height * zoom) / 2)
    void setViewport({ x, y, zoom }, { duration: 0 })
  }, [current, setViewport])

  const open = (id: string) => { setSelected(null); change(openLevel(settings, id)) }
  const nodes: Node[] = useMemo(() => {
    if (!current) return []
    const facts = new Map(level.nodes.map((n) => [n.id, n]))
    return current.nodes.flatMap((box) => {
      const fact = facts.get(box.id)
      if (!fact) return []
      const data: ChartNodeData = { fact, kindLabel: profile.kinds[fact.kind]?.label ?? fact.kind, openable: canOpen(fact, profile), onOpen: open, hiddenChildren: settings.collapsed.includes(fact.id) ? childCounts.get(fact.id) ?? 0 : null }
      return [{ id: box.id, type: 'chart', position: { x: box.x, y: box.y }, width: box.width, height: box.height, style: { width: box.width, height: box.height }, data, selected: box.id === selected, draggable: false, connectable: false } satisfies Node]
    })
    // open reads settings, which changes level, which changes current.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, level, profile, selected, settings.collapsed, childCounts])
  const edges: Edge[] = useMemo(() => (current?.edges ?? []).map((e) => {
    const data: ChartEdgeData = { edge: e }
    return { id: e.id, source: e.from, target: e.to, type: 'chart', data, markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--cc-line)' }, selectable: true } satisfies Edge
  }), [current])

  const skipped = factList.problems.filter((p) => /skipp/i.test(p.message) && (!owner?.file || p.file === owner.file)).length
  const node = selected ? factList.nodes.find((n) => n.id === selected) : undefined
  return (
    <div className="cc-root">
      <div className="cc-toolbar">
        {canGoBack(factList, settings) && <button type="button" className="cc-back" onClick={() => { setSelected(null); change(openLevel(settings, parentLevel(factList, settings))) }}>Back</button>}
        <span className="cc-title">{owner?.name ?? ''}</span>
        <button type="button" className="cc-fit" onClick={() => void fitView({ padding: FIT_PADDING / Math.max(1, Math.min(canvas.current?.clientWidth ?? 1, canvas.current?.clientHeight ?? 1)), minZoom: 0.02, maxZoom: 1, duration: 200 })}>Fit all</button>
        <button type="button" className="cc-side-toggle" aria-pressed={sideOpen} onClick={() => setSideOpen(!sideOpen)}>{sideOpen ? 'Hide panels' : 'Show panels'}</button>
      </div>
      <div className="cc-main">
      <div className="cc-canvas" ref={canvas}>
        {failureText && <div role="alert" className="cc-alert">{failureText}</div>}
        {!failureText && capped.notice && <div role="status" className="cc-alert cc-notice">{capped.notice}</div>}
        {!failureText && level.nodes.length === 0 && (
          <div role="status" className="cc-empty">No items in this module{skipped > 0 ? ` (${skipped} skipped, see Problems)` : ''}</div>
        )}
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} nodesDraggable={false} nodesConnectable={false} elementsSelectable minZoom={0.02} proOptions={{ hideAttribution: true }}
          onNodeClick={(_, n) => { setSelected(n.id); onSelect?.(n.id) }} onPaneClick={() => { setSelected(null); onSelect?.(null) }}>
          <Background />
          {!fits && <MiniMap position="bottom-left" style={{ width: 140, height: 90 }} pannable zoomable className="cc-minimap" nodeColor="var(--cc-line)" nodeStrokeWidth={0} maskColor="var(--cc-mask)" />}
        </ReactFlow>
      </div>
      {sideOpen && <div className="cc-side">
        <HidingPanel settings={settings} profile={profile} names={names} onChange={change} shownLinkKinds={shownKinds} onShownLinkKinds={setShownKinds} />
        {node && (
          <InfoPanel list={factList} node={node} collapsed={settings.collapsed.includes(node.id)} focused={settings.focus?.id === node.id}
            onCollapse={(id) => change(toggleCollapsed(settings, id))} onFocus={(id) => change(setFocus(settings, id, settings.focus?.n ?? 1))} onClose={() => setSelected(null)} />
        )}
      </div>}
      </div>
    </div>
  )
}
