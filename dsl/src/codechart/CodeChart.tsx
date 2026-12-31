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
import { applyHidingWithInfo, DEFAULT_HIDE_SETTINGS, type HideSettings } from '../hiding/applyHiding'
import { canGoBack, canOpen, levelOwner, openLevel, parentLevel, setFocus, toggleCollapsed } from './chartLevel'
import { ChartEdgeView, type ChartEdgeData } from './ChartEdgeView'
import { ChartNode, type ChartNodeData } from './ChartNode'
import { computeFit, FIT_ALL_BELOW, FIT_ALL_ZOOM, FIT_PADDING, MIN_FIT_ZOOM } from './fitView'
import { HidingPanel } from './HidingPanel'
import { InfoPanel } from './InfoPanel'
import './codechart.css'

const nodeTypes = { chart: ChartNode }
const edgeTypes = { chart: ChartEdgeView }

const NARROW_CANVAS = 1000
// More links than this and every label would sit on a hairball: labels show only for the link under the pointer or selected.
export const DENSE_LINKS = 60

export interface CodeChartProps {
  factList: FactList
  profile?: LanguageProfile
  /** Controlled settings; leave out and the chart keeps its own. */
  settings?: HideSettings
  onSettingsChange?: (s: HideSettings) => void
  /** Start values for reload: the chart keeps its own state after that and reports changes. */
  initialSettings?: HideSettings
  initialLevelId?: string
  onLevelChange?: (id: string) => void
  /** Called when a node is clicked (the info panel opens on its own). */
  onSelect?: (id: string | null) => void
  /** Replaceable for tests. */
  layout?: (level: LevelInput, sizes: NodeSizeFn) => Promise<ChartLayout>
}

// Says why a level is empty: a setting hid its items, else only macro_rules! (not drawn), else nothing in it.
export function emptyMessage(data: { macroRules?: number } | undefined, skipped: number, hiddenPrivate: number, hiddenAny: number): string {
  if (hiddenPrivate > 0) return `${hiddenPrivate} items hidden by Hide private`
  if (hiddenAny > 0) return `${hiddenAny} items hidden by the chart settings`
  const macros = data?.macroRules ?? 0
  if (macros > 0) return `Only macro_rules! here (${macros}): macros are not drawn`
  return `No items in this module${skipped > 0 ? ` (${skipped} skipped, see Problems)` : ''}`
}

export function CodeChart(props: CodeChartProps) {
  return (
    <ReactFlowProvider>
      <Chart {...props} />
    </ReactFlowProvider>
  )
}

function Chart({ factList, profile = rustProfile, settings: controlled, onSettingsChange, initialSettings, initialLevelId, onLevelChange, onSelect, layout = layoutLevel }: CodeChartProps) {
  const [own, setOwn] = useState<HideSettings>(() => ({ ...(initialSettings ?? DEFAULT_HIDE_SETTINGS), ...(initialLevelId ? { opened: initialLevelId } : {}) }))
  const settings = controlled ?? own
  const change = (s: HideSettings) => { setOwn(s); onSettingsChange?.(s) }
  const [selected, setSelected] = useState<string | null>(null)
  const [result, setResult] = useState<{ level: LevelInput; layout: ChartLayout } | null>(null)
  const [shownKinds, setShownKinds] = useState<string[]>([])
  const [sideOpen, setSideOpen] = useState(true)
  const [failure, setFailure] = useState<{ level: LevelInput; message: string } | null>(null)
  const [outside, setOutside] = useState(0)
  const [zoomedOut, setZoomedOut] = useState(false)
  const [pointed, setPointed] = useState<{ edge?: string; node?: string }>({})
  const [edgePicked, setEdgePicked] = useState<string | null>(null)
  const fitted = useRef<string>('')
  const pointerMoved = useRef(true)
  const { fitView, setViewport } = useReactFlow()
  const canvas = useRef<HTMLDivElement>(null)

  const { list: hidden, hiddenCounts } = useMemo(() => applyHidingWithInfo(factList, settings, profile), [factList, settings, profile])
  const owner = levelOwner(factList, settings)
  const levelId = owner?.id ?? factList.root
  useEffect(() => { onLevelChange?.(levelId) }, [levelId]) // eslint-disable-line react-hooks/exhaustive-deps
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
  // Fit when a new level or a different node count arrives (filters); a selection or a setting that keeps the nodes
  // leaves the user's zoom and pan alone.
  useEffect(() => {
    if (!current) return
    const key = `${owner?.id ?? ''}:${current.nodes.length}`
    if (fitted.current === key) return
    fitted.current = key
    const { clientWidth: width = 0, clientHeight: height = 0 } = canvas.current ?? {} // the canvas only; the side panels are outside it
    // Own viewport maths, not fitView: it needs no measured nodes, so nothing is clipped at the top edge on first draw.
    const fit = computeFit(current, width, height, current.nodes.length < FIT_ALL_BELOW ? FIT_ALL_ZOOM : MIN_FIT_ZOOM)
    pointerMoved.current = false // the pointer rests on whatever the new level drew under it; ignore that until it moves
    setPointed({})
    setOutside(fit.outside)
    setZoomedOut(fit.outside > 0 || fit.viewport.zoom < 0.7)
    void setViewport(fit.viewport, { duration: 0 })
  }, [current, owner, setViewport])
  // The link or node under the pointer (else the clicked one) is lit with what it touches; everything else fades.
  const dense = (current?.edges.length ?? 0) > DENSE_LINKS
  const lit = useMemo(() => {
    const edgeId = pointed.edge ?? (pointed.node ? undefined : edgePicked ?? undefined)
    const nodeId = pointed.node ?? (edgeId ? undefined : selected ?? undefined)
    const touching = edgeId ? (current?.edges ?? []).filter((e) => e.id === edgeId) : nodeId ? (current?.edges ?? []).filter((e) => e.from === nodeId || e.to === nodeId) : []
    if (touching.length === 0) return null
    return { edges: new Set(touching.map((e) => e.id)), nodes: new Set([...touching.flatMap((e) => [e.from, e.to]), ...(nodeId ? [nodeId] : [])]) }
  }, [current, pointed, edgePicked, selected])
  const fitAll = () => { setOutside(0); void fitView({ padding: FIT_PADDING / Math.max(1, Math.min(canvas.current?.clientWidth ?? 1, canvas.current?.clientHeight ?? 1)), minZoom: 0.02, maxZoom: 1, duration: 200 }) }
  const open = (id: string) => { setSelected(null); change(openLevel(settings, id)) }
  const nodes: Node[] = useMemo(() => {
    if (!current) return []
    const facts = new Map(level.nodes.map((n) => [n.id, n]))
    return current.nodes.flatMap((box) => {
      const fact = facts.get(box.id)
      if (!fact) return []
      const data: ChartNodeData = { fact, kindLabel: profile.kinds[fact.kind]?.label ?? fact.kind, openable: canOpen(fact, profile), onOpen: open, hiddenChildren: settings.collapsed.includes(fact.id) ? childCounts.get(fact.id) ?? 0 : null }
      const className = lit && !lit.nodes.has(box.id) ? 'cc-dim' : undefined
      return [{ id: box.id, type: 'chart', className, position: { x: box.x, y: box.y }, width: box.width, height: box.height, style: { width: box.width, height: box.height }, data, selected: box.id === selected, draggable: false, connectable: false } satisfies Node]
    })
    // open reads settings, which changes level, which changes current.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, level, profile, selected, settings.collapsed, childCounts, lit])
  const edges: Edge[] = useMemo(() => (current?.edges ?? []).map((e) => {
    const hot = lit?.edges.has(e.id) ?? false
    const data: ChartEdgeData = { edge: e, showLabel: !dense || hot }
    return { id: e.id, source: e.from, target: e.to, type: 'chart', className: hot ? 'cc-hot' : lit ? 'cc-dim' : undefined, data, markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--cc-line)' }, selectable: true } satisfies Edge
  }), [current, lit, dense])

  const skipped = factList.problems.filter((p) => /skipp/i.test(p.message) && (!owner?.file || p.file === owner.file)).length
  const node = selected ? factList.nodes.find((n) => n.id === selected) : undefined
  return (
    <div className="cc-root">
      <div className="cc-toolbar">
        {canGoBack(factList, settings) && <button type="button" className="cc-back" onClick={() => { setSelected(null); change(openLevel(settings, parentLevel(factList, settings))) }}>Back</button>}
        <span className="cc-title">{owner?.name ?? ''}</span>
        <button type="button" className="cc-fit" onClick={fitAll}>Fit all</button>
        <button type="button" className="cc-side-toggle" aria-pressed={sideOpen} onClick={() => setSideOpen(!sideOpen)}>{sideOpen ? 'Hide panels' : 'Show panels'}</button>
      </div>
      <div className="cc-main">
      <div className="cc-canvas" ref={canvas} onPointerMoveCapture={() => { pointerMoved.current = true }}>
        {failureText && <div role="alert" className="cc-alert">{failureText}</div>}
        {!failureText && capped.notice && <div role="status" className="cc-alert cc-notice">{capped.notice}</div>}
        {outside > 0 && <div role="status" className="cc-outside">{outside} more nodes outside the view: <button type="button" onClick={fitAll}>Fit all</button></div>}
        {!current && !failureText && level.nodes.length > 0 && <div role="status" className="cc-progress">Laying out {level.nodes.length} nodes…</div>}
        {!failureText && level.nodes.length === 0 && (
          <div role="status" className="cc-empty">{emptyMessage(owner?.data, skipped, hiddenCounts[owner?.id ?? ''] ?? 0, childCounts.get(owner?.id ?? '') ?? 0)}</div>
        )}
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} nodesDraggable={false} nodesConnectable={false} elementsSelectable minZoom={0.02} proOptions={{ hideAttribution: true }}
          onNodeClick={(_, n) => { setSelected(n.id); setEdgePicked(null); onSelect?.(n.id) }} onPaneClick={() => { setSelected(null); setEdgePicked(null); onSelect?.(null) }}
          onEdgeClick={(_, e) => { setEdgePicked(e.id); setSelected(null); onSelect?.(null) }} onEdgeMouseEnter={(_, e) => { if (pointerMoved.current) setPointed({ edge: e.id }) }} onEdgeMouseLeave={() => setPointed({})}
          onNodeMouseEnter={(_, n) => { if (pointerMoved.current) setPointed({ node: n.id }) }} onNodeMouseLeave={() => setPointed({})}>
          <Background />
          {zoomedOut && <MiniMap position="bottom-left" style={{ width: 140, height: 90 }} pannable zoomable className="cc-minimap" nodeColor="var(--cc-line)" nodeStrokeWidth={0} maskColor="var(--cc-mask)" />}
        </ReactFlow>
      </div>
      {sideOpen && <div className="cc-side">
        <HidingPanel settings={settings} profile={profile} names={names} onChange={change} shownLinkKinds={shownKinds} onShownLinkKinds={setShownKinds} />
        {node && (
          <InfoPanel list={factList} node={node} hasLinks={factList.links.some((l) => l.from === node.id || l.to === node.id) || level.links.some((l) => l.from === node.id || l.to === node.id)} collapsed={settings.collapsed.includes(node.id)} focused={settings.focus?.id === node.id}
            onCollapse={(id) => change(toggleCollapsed(settings, id))} onFocus={(id) => change(setFocus(settings, id, settings.focus?.n ?? 1))} onClose={() => setSelected(null)} />
        )}
      </div>}
      </div>
    </div>
  )
}
