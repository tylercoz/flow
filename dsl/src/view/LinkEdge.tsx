import { BaseEdge, EdgeLabelRenderer, getBezierPath, getSmoothStepPath, Position as RfPosition, type EdgeProps } from '@xyflow/react'
import type { Position } from '../domain/NodeBounds'
import { useApp } from './AppProvider'
import type { LinkRoute } from '../layout/LayoutGraph'
import { labelSize } from '../layout/LayoutGraphBuilder'
import { backLinkPath, loopsUnder, routePath, routePathUnderLabel, yAtX } from './linkPath'
import { useStore } from './useStore'
// Distance (px) before the target where merged links join into one line.
const MERGE_DISTANCE = 24
// How far (px) a link that loops under its nodes drops before it runs across.
const LOOP_DROP = 28
// Gap (px) between a label's bottom and its line.
const LABEL_LIFT = 2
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
  // A link that loops under both nodes needs room to drop, run across and rise; a Bezier between two bottom handles is almost flat, so its arrowhead floats beside the line instead of ending it.
  const loops = loopsUnder(geometry.sourcePosition, targetPosition)
  const pathTo = (x: number, y: number) =>
    loops ? getSmoothStepPath({ sourceX, sourceY, targetX: x, targetY: y, targetPosition, borderRadius: 12, offset: LOOP_DROP, ...geometry }) : getBezierPath({ sourceX, sourceY, targetX: x, targetY: y, targetPosition, ...geometry })
  const lane = data?.backLane as { lane: number; bottom: number; right: number; left: number } | undefined
  const [bezier, labelX, labelY] = pathTo(targetX, targetY)
  // Merged edges of one target handle all pass through the same join point, so their last segment overlaps.
  const join = data?.merged ? joinPoint({ x: targetX, y: targetY }, targetPosition) : null
  const under = lane && backLinkPath({ source: { x: sourceX, y: sourceY }, target: { x: targetX, y: targetY }, bottom: lane.bottom, right: lane.right, left: lane.left, lane: lane.lane, merged: !!data?.merged })
  const route = data?.route as LinkRoute | undefined
  // ELK's label box is narrower than the tag, but they share a centre.
  const tag = route?.label ? { x: route.label.x + route.label.width / 2, y: route.label.y + route.label.height / 2 } : null
  const width = link?.name ? labelSize(link.name)?.width : undefined
  const path = under ? under.path : route ? (tag && width ? routePathUnderLabel(route.points, { x: sourceX, y: sourceY }, { x: targetX, y: targetY }, { from: tag.x - width / 2, to: tag.x + width / 2 }) : routePath(route.points, { x: sourceX, y: sourceY }, { x: targetX, y: targetY })) : join ? `${pathTo(join.x, join.y)[0]} L ${targetX} ${targetY}` : bezier
  // Every label rests on its line: an ELK label on the stretch of line drawn at ELK's height under it, the rest on the line point.
  const lift = `calc(-100% - ${LABEL_LIFT}px)`
  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} interactionWidth={20} className={[data?.dashed && 'link-portless', data?.back && 'link-back'].filter(Boolean).join(' ') || undefined} />
      {link?.name && (
        <EdgeLabelRenderer>
          <div data-link={id} className={`link-label nodrag nopan${selected ? ' selected' : ''}`} style={{ transform: `translate(-50%, ${lift}) translate(${under?.labelX ?? tag?.x ?? labelX}px, ${under?.labelY ?? (tag ? yAtX(route!.points, tag.x) : labelY)}px)` }}>
            {link.name}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}
