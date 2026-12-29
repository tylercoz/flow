import { useState } from 'react'
import { Handle, NodeResizer, useReactFlow, type NodeProps, type ResizeParams } from '@xyflow/react'
import type { Size } from '../domain/NodeBounds'
import { SIDE_PORTS } from '../domain/ResourceKinds'
import { useApp } from './AppProvider'
import { SIDE_POSITIONS } from './PlacementNode'
import { RenameInput, useRenameController } from './RenameInput'
import { FRAME_SIZE, defaultSizeOf, sizeLookup } from './frameSelection'
import { useStore } from './useStore'
const BOX_MIN_SIZE = { width: 120, height: 48 }
// A diamond's text area is about half its box, so it needs more room than a rectangle, plus about 30% padding around the text.
const DIAMOND_MIN_SIZE = { width: 182, height: 104 }
const FRAME_MIN_SIZE = { width: 120, height: 80 }
// A UML-style node that belongs to the open Level only; it has no Resource, ports or data type.
export function ShapeNode({ id, selected }: NodeProps) {
  const { navigator, workspace, views, history } = useApp()
  const { getNodes } = useReactFlow()
  useStore(workspace)
  useStore(views)
  const controller = useRenameController()
  useStore(controller)
  // React Flow's width and height props are the measured size, which already includes the floor below, so the box
  // could never shrink back to its default. Only NodeResizer's live size overrides the stored one.
  const [resizing, setResizing] = useState<Size | null>(null)
  const shape = navigator.current.shape(id)
  if (!shape) return null
  const isDiamond = shape.kind === 'diamond'
  const isFrame = shape.kind === 'frame'
  const min = isDiamond ? DIAMOND_MIN_SIZE : isFrame ? FRAME_MIN_SIZE : BOX_MIN_SIZE
  // Only the default is large; a user may resize a Frame below it.
  const base = isFrame ? shape.size ?? FRAME_SIZE : shape.size
  // The stored size is a floor the box can grow past to fit its text.
  const size = resizing ?? base
  const floor = {
    minWidth: Math.max(min.width, size?.width ?? 0),
    minHeight: Math.max(min.height, size?.height ?? 0),
  }
  const onResize = (_: unknown, { width, height }: ResizeParams) => setResizing({ width, height })
  // One group, so the resize and the membership it changes are one undo step.
  const onResizeEnd = (_: unknown, { x, y, width, height }: ResizeParams) => {
    setResizing(null)
    history.beginGroup()
    try {
      shape.setBounds({ x, y }, { width, height })
      const diagram = navigator.current
      // Measured sizes are not updated yet for the node just resized, so its new size is passed in.
      diagram.refreshFrames(
        sizeLookup(getNodes(), (nid) => (diagram.placement(nid) ?? diagram.shape(nid))?.size, (nid) => defaultSizeOf(diagram.shape(nid)?.kind === 'frame'), { id, size: { width, height } }),
      )
    } finally {
      history.endGroup()
    }
  }
  if (isFrame) {
    return (
      <>
        <NodeResizer isVisible={selected && !views.readOnly} minWidth={min.width} minHeight={min.height} onResize={onResize} onResizeEnd={onResizeEnd} />
        {/* No handles: a Frame takes no Links. */}
        <div style={floor} className="frame-node" onDoubleClick={() => controller.start(id)}>
          {controller.editingId === id ? <RenameInput target={shape} controller={controller} /> : <span className="frame-title">{shape.name}</span>}
        </div>
      </>
    )
  }
  return (
    <>
      <NodeResizer isVisible={selected && !views.readOnly} minWidth={min.width} minHeight={min.height} onResize={onResize} onResizeEnd={onResizeEnd} />
      <div style={floor} className={isDiamond ? 'placement-node diamond-node' : 'placement-node'} onDoubleClick={() => controller.start(id)}>
        {/* The outline is a polygon because a clip-path would also clip the border and the handles. */}
        {isDiamond && (
          <svg className="diamond-shape" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <polygon points="50,0 100,50 50,100 0,50" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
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
