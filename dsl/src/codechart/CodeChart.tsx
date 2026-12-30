import { Background, ReactFlow, ReactFlowProvider, useReactFlow, MarkerType, type Edge, type Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useEffect, useMemo, useState } from 'react'
import { layoutLevel } from '../codelayout/layoutLevel'
import { levelOf } from '../codelayout/levelOf'
import { nodeSize } from '../codelayout/nodeSize'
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
  const { fitView } = useReactFlow()

  const hidden = useMemo(() => applyHiding(factList, settings, profile), [factList, settings, profile])
  const owner = levelOwner(factList, settings)
  const level = useMemo(() => levelOf(hidden, owner?.id ?? factList.root), [hidden, owner, factList.root])
  const names = useMemo(() => new Map(factList.nodes.map((n) => [n.id, n.name])), [factList])

  useEffect(() => {
    let stale = false
    void layout(level, nodeSize).then((l) => { if (!stale) setResult({ level, layout: l }) })
    return () => { stale = true }
  }, [level, layout])
  // Only draw a layout that belongs to the level on screen.
  const current = result && result.level === level ? result.layout : null
  useEffect(() => { if (current) void fitView({ padding: 0.2, duration: 200 }) }, [current, fitView])

  const open = (id: string) => { setSelected(null); change(openLevel(settings, id)) }
  const nodes: Node[] = useMemo(() => {
    if (!current) return []
    return current.nodes.flatMap((box) => {
      const fact = level.nodes.find((n) => n.id === box.id)
      if (!fact) return []
      const data: ChartNodeData = { fact, kindLabel: profile.kinds[fact.kind]?.label ?? fact.kind, openable: canOpen(fact, profile), onOpen: open }
      return [{ id: box.id, type: 'chart', position: { x: box.x, y: box.y }, width: box.width, height: box.height, style: { width: box.width, height: box.height }, data, selected: box.id === selected, draggable: false, connectable: false } satisfies Node]
    })
    // open reads settings, which changes level, which changes current.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, level, profile, selected])
  const edges: Edge[] = useMemo(() => (current?.edges ?? []).map((e) => {
    const data: ChartEdgeData = { edge: e }
    return { id: e.id, source: e.from, target: e.to, type: 'chart', data, markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--muted)' }, selectable: true } satisfies Edge
  }), [current])

  const node = selected ? factList.nodes.find((n) => n.id === selected) : undefined
  return (
    <div className="cc-root">
      <div className="cc-toolbar">
        {canGoBack(factList, settings) && <button type="button" className="cc-back" onClick={() => { setSelected(null); change(openLevel(settings, parentLevel(factList, settings))) }}>Back</button>}
        <span className="cc-title">{owner?.name ?? ''}</span>
      </div>
      <div className="cc-canvas">
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} nodesDraggable={false} nodesConnectable={false} elementsSelectable minZoom={0.1} proOptions={{ hideAttribution: true }}
          onNodeClick={(_, n) => { setSelected(n.id); onSelect?.(n.id) }} onPaneClick={() => { setSelected(null); onSelect?.(null) }}>
          <Background />
        </ReactFlow>
      </div>
      <div className="cc-side">
        <HidingPanel settings={settings} profile={profile} names={names} onChange={change} />
        {node && (
          <InfoPanel list={factList} node={node} collapsed={settings.collapsed.includes(node.id)} focused={settings.focus?.id === node.id}
            onCollapse={(id) => change(toggleCollapsed(settings, id))} onFocus={(id) => change(setFocus(settings, id, settings.focus?.n ?? 1))} onClose={() => setSelected(null)} />
        )}
      </div>
    </div>
  )
}
