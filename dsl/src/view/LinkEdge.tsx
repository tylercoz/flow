import { BaseEdge, EdgeLabelRenderer, getBezierPath, Position as RfPosition, type EdgeProps } from '@xyflow/react'
import type { Position } from '../domain/NodeBounds'
import { useApp } from './AppProvider'
import { useStore } from './useStore'
// Distance (px) before the target where merged links join into one line.
const MERGE_DISTANCE = 24
// The point MERGE_DISTANCE away from the handle, outward along the side the handle sits on.
function joinPoint(target: Position, side: RfPosition): Position {
  const d = MERGE_DISTANCE
  if (side === RfPosition.Left) return { x: target.x - d, y: target.y }
  if (side === RfPosition.Right) return { x: target.x + d, y: target.y }
  if (side === RfPosition.Top) return { x: target.x, y: target.y - d }
  return { x: target.x, y: target.y + d }
}
// Replaces React Flow's built-in label so the text can be styled like the rest of the chart.
export function LinkEdge({ id, markerEnd, selected, sourceX, sourceY, targetX, targetY, data, targetPosition, ...geometry }: EdgeProps) {
  const { project, navigator } = useApp()
  useStore(project)
  const link = navigator.current.links.find((l) => l.id === id)
  const [bezier, labelX, labelY] = getBezierPath({ sourceX, sourceY, targetX, targetY, targetPosition, ...geometry })
  // Merged edges of one target handle all pass through the same join point, so their last segment overlaps.
  const join = data?.merged ? joinPoint({ x: targetX, y: targetY }, targetPosition) : null
  const path = join ? `${getBezierPath({ sourceX, sourceY, targetX: join.x, targetY: join.y, ...geometry, targetPosition })[0]} L ${targetX} ${targetY}` : bezier
  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} interactionWidth={20} className={data?.dashed ? 'link-portless' : undefined} />
      {link?.name && (
        <EdgeLabelRenderer>
          <div className={`link-label nodrag nopan${selected ? ' selected' : ''}`} style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}>
            {link.name}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}
