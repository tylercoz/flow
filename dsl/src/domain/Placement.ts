import type { EditLock } from './EditLock'
import { NodeBounds, type Position, type Size } from './NodeBounds'

// A leaf node that shows one shared Resource in a Diagram. Name and type live on the Resource,
// so a Placement has no name or ports of its own.
export class Placement {
  readonly id: string
  readonly resourceId: string
  private readonly bounds: NodeBounds
  constructor(id: string, resourceId: string, position: Position, onChange: () => void, size?: Size, lock?: EditLock) {
    this.id = id
    this.resourceId = resourceId
    this.bounds = new NodeBounds(position, onChange, size, lock)
  }
  get position(): Readonly<Position> {
    return this.bounds.position
  }
  get size(): Readonly<Size> | undefined {
    return this.bounds.size
  }
  setBounds(p: Position, s: Size): void {
    this.bounds.setBounds(p, s)
  }
  setPositionSilently(p: Position): void {
    this.bounds.setPositionSilently(p)
  }
  setPosition(p: Position): void {
    this.bounds.setPosition(p)
  }
}
