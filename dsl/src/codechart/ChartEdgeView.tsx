import { BaseEdge, EdgeLabelRenderer, type EdgeProps } from '@xyflow/react'
import type { ChartEdge } from '../codelayout/types'

export interface ChartEdgeData extends Record<string, unknown> { edge: ChartEdge; /** False on a dense level until the link is lit. */ showLabel: boolean }

// Draws the layout's own route; no label box, the text sits above the line.
export function ChartEdgeView({ id, data, markerEnd, selected }: EdgeProps) {
  const { edge, showLabel } = data as ChartEdgeData
  const path = edge.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
  // The layout already put the count into the label and sized the box for it.
  const text = edge.label
  const box = edge.labelBox
  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} interactionWidth={16} className={edge.certainty === 'approximate' ? 'cc-edge cc-approx' : 'cc-edge'} />
      {text && box && showLabel && (
        <EdgeLabelRenderer>
          <div className={`cc-link-label nodrag nopan${selected ? ' selected' : ''}`} style={{ transform: `translate(-50%, -50%) translate(${box.x + box.width / 2}px, ${box.y + box.height / 2}px)` }}>
            {text}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

