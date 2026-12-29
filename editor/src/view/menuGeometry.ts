import type { NodeBox } from '../domain/Geometry'
import type { Position, Size } from '../domain/NodeBounds'
import { NODE_SIZE } from './nodeSize'
// Clear of the component, so the brought-up nodes do not land on top of it.
const BRING_UP_GAP = 40
/** Top-left for nodes brought up a Level: just right of the component's Placement, on its row. */
export function bringUpOrigin(componentPlacement: { position: Position; size?: Size }, measured?: Size): Position {
  const size = measured ?? componentPlacement.size ?? NODE_SIZE
  return { x: componentPlacement.position.x + size.width + BRING_UP_GAP, y: componentPlacement.position.y }
}
/** Boxes for Align and Distribute; ids that are no longer on the Level are skipped. */
export function boxesOf(ids: Iterable<string>, positionOf: (id: string) => Position | undefined, sizeOf: (id: string) => Size): NodeBox[] {
  return [...ids].flatMap((id) => {
    const p = positionOf(id)
    return p ? [{ id, x: p.x, y: p.y, ...sizeOf(id) }] : []
  })
}
