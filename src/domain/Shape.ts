import { EditLock } from './EditLock'
import { NodeBounds, type Position, type Size } from './NodeBounds'
export const SHAPE_KINDS = ['box', 'diamond'] as const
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
  constructor(id: string, kind: ShapeKind, name: string, position: Position, onChange: () => void, size?: Size, lock: EditLock = new EditLock()) {
    this.id = id
    this.kind = kind
    this._name = name
    this.onChange = onChange
    this.lock = lock
    this.bounds = new NodeBounds(position, onChange, size, lock)
  }
  get name(): string {
    return this._name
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
  setBounds(p: Position, s: Size): void {
    this.bounds.setBounds(p, s)
  }
  setPosition(p: Position): void {
    this.bounds.setPosition(p)
  }
}
