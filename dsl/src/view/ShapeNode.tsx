import type { NodeProps } from '@xyflow/react'
import { useApp } from './AppProvider'
import { SideHandles } from './PlacementNode'
import { useStore } from './useStore'
// A UML-style node that belongs to the open level only; it has no resource, ports or data type.
export function ShapeNode({ id }: NodeProps) {
  const { project, navigator } = useApp()
  useStore(project)
  const shape = navigator.current.shape(id)
  if (!shape) return null
  if (shape.kind === 'frame') {
    // No handles: a frame takes no links. The node's size comes from the layout.
    return (
      <div className="frame-node">
        <span className="frame-title">{shape.name}</span>
      </div>
    )
  }
  const isDiamond = shape.kind === 'diamond'
  return (
    <div className={isDiamond ? 'placement-node diamond-node' : 'placement-node'}>
      {/* The outline is a polygon because a clip-path would also clip the border and the handles. */}
      {isDiamond && (
        <svg className="diamond-shape" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <polygon points="50,0 100,50 50,100 0,50" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      <div className="placement-text">
        <span className="placement-name">{shape.name}</span>
      </div>
      <SideHandles />
    </div>
  )
}
