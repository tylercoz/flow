import { Handle, NodeResizer, type NodeProps, type ResizeParams } from '@xyflow/react'
import { SIDE_PORTS } from '../domain/ResourceKinds'
import { useApp } from './AppProvider'
import { SIDE_POSITIONS } from './PlacementNode'
import { RenameInput, useRenameController } from './RenameInput'
import { ResourceIcon } from './resourceIcons'
import { useStore } from './useStore'
const BOX_MIN_SIZE = { width: 120, height: 48 }
// A diamond's text area is about half its box, so it needs more room than a rectangle.
const DIAMOND_MIN_SIZE = { width: 140, height: 80 }
// A UML-style node that belongs to the open Level only; it has no Resource, ports or data type.
export function ShapeNode({ id, selected, width, height }: NodeProps) {
  const { navigator, workspace, views } = useApp()
  useStore(workspace)
  useStore(views)
  const controller = useRenameController()
  useStore(controller)
  const shape = navigator.current.shape(id)
  if (!shape) return null
  const isDiamond = shape.kind === 'diamond'
  const min = isDiamond ? DIAMOND_MIN_SIZE : BOX_MIN_SIZE
  // The node has a width and height only while NodeResizer drags it; the stored size is a floor otherwise.
  const floor = {
    minWidth: Math.max(min.width, width ?? shape.size?.width ?? 0),
    minHeight: Math.max(min.height, height ?? shape.size?.height ?? 0),
  }
  const onResizeEnd = (_: unknown, { x, y, width, height }: ResizeParams) => shape.setBounds({ x, y }, { width, height })
  return (
    <>
      <NodeResizer isVisible={selected && !views.readOnly} minWidth={min.width} minHeight={min.height} onResizeEnd={onResizeEnd} />
      <div style={floor} className={isDiamond ? 'placement-node diamond-node' : 'placement-node'} onDoubleClick={() => controller.start(id)}>
        {/* The outline is a polygon because a clip-path would also clip the border and the handles. */}
        {isDiamond && (
          <svg className="diamond-shape" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <polygon points="50,0 100,50 50,100 0,50" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
        {!isDiamond && <ResourceIcon kind={shape.kind} />}
        <div className="placement-text">
          {controller.editingId === id ? (
            <RenameInput target={shape} controller={controller} />
          ) : (
            <span className="placement-name">{shape.name}</span>
          )}
        </div>
        {SIDE_PORTS.map((side) => (
          <span key={side}>
            {/* Same overlap and ordering as PlacementNode: the source goes last so a drag starts a Link from it. */}
            <Handle id={side} type="target" position={SIDE_POSITIONS[side]} />
            <Handle id={side} type="source" position={SIDE_POSITIONS[side]} />
          </span>
        ))}
      </div>
    </>
  )
}
