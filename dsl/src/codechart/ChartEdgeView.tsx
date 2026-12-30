import { BaseEdge, EdgeLabelRenderer, type EdgeProps } from '@xyflow/react'
import type { ChartEdge } from '../codelayout/types'

export interface ChartEdgeData extends Record<string, unknown> { edge: ChartEdge }

// Draws the layout's own route; no label box, the text sits above the line.
export function ChartEdgeView({ id, data, markerEnd, selected }: EdgeProps) {
  const { edge } = data as ChartEdgeData
  const path = edge.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
  const text = edge.label ? (edge.count > 1 ? `${edge.label} x${edge.count}` : edge.label) : edge.count > 1 ? `x${edge.count}` : null
  const box = edge.labelBox
  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} interactionWidth={16} className={edge.certainty === 'approximate' ? 'cc-edge cc-approx' : 'cc-edge'} />
      {text && box && (
        <EdgeLabelRenderer>
          <div className={`cc-link-label nodrag nopan${selected ? ' selected' : ''}`} style={{ transform: `translate(-50%, -50%) translate(${box.x + box.width / 2}px, ${box.y + box.height / 2}px)` }}>
            {text}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

