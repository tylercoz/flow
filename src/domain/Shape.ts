import { DomainError } from './DomainError'
import { EditLock } from './EditLock'
import { NodeBounds, type Position, type Size } from './NodeBounds'
export const SHAPE_KINDS = ['box', 'diamond', 'frame'] as const
export type ShapeKind = (typeof SHAPE_KINDS)[number]
// Checks list membership, so inherited keys such as "toString" are not treated as kinds.
export const isShapeKind = (v: unknown): v is ShapeKind => (SHAPE_KINDS as readonly unknown[]).includes(v)
// A UML-style node owned by one Diagram. Unlike a Placement it points at no shared Resource, so it exists
// on that Level only and is deleted with it.
export class Shape {
  readonly id: string
  readonly kind: ShapeKind
  private _name: string
  private readonly bounds: NodeBounds
  private readonly onChange: () => void
  private readonly lock: EditLock
  private _members: readonly string[]
  // Ids of the nodes inside a frame; always empty for other kinds.
  constructor(id: string, kind: ShapeKind, name: string, position: Position, onChange: () => void, size?: Size, lock: EditLock = new EditLock(), members: readonly string[] = []) {
    this.id = id
    this.kind = kind
    this._name = name
    this.onChange = onChange
    this.lock = lock
    this._members = kind === 'frame' ? [...members] : []
    this.bounds = new NodeBounds(position, onChange, size, lock)
  }
  get name(): string {
    return this._name
  }
  get members(): readonly string[] {
    return this._members
  }
  get position(): Readonly<Position> {
    return this.bounds.position
  }
  get size(): Readonly<Size> | undefined {
    return this.bounds.size
  }
  setName(name: string): void {
    this.lock.assertEditable()
    this._name = name
    this.onChange()
  }
  setMembers(ids: readonly string[]): void {
    this.lock.assertEditable()
    if (this.kind !== 'frame') throw new DomainError('INVALID_MEMBER', 'Only a frame has members.')
    this._members = [...ids]
    this.onChange()
  }
  // Silent, so Diagram.refreshFrames can notify once for all frames.
  setMembersSilently(ids: readonly string[]): void {
    this._members = [...ids]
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
