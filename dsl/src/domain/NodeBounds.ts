import { EditLock } from './EditLock'
export type Position = { x: number; y: number }

export type Size = { width: number; height: number }

export class NodeBounds {
  private _position: Position
  // Undefined until the user resizes, so the box keeps fitting its content.
  private _size: Size | undefined
  private readonly onChange: () => void
  private readonly lock: EditLock
  constructor(position: Position, onChange: () => void, size?: Size, lock: EditLock = new EditLock()) {
    this._position = { ...position }
    this._size = size && { ...size }
    this.onChange = onChange
    this.lock = lock
  }
  get position(): Readonly<Position> {
    return this._position
  }
  get size(): Readonly<Size> | undefined {
    return this._size
  }
  // Position and size change together because resizing from the top or left edge moves the origin.
  setBounds(p: Position, s: Size): void {
    this.lock.assertEditable()
    this._position = { x: p.x, y: p.y }
    this._size = { width: s.width, height: s.height }
    this.onChange()
  }
  // For batch moves: the caller notifies once for the whole batch.
  setPositionSilently(p: Position): void {
    this.lock.assertEditable()
    this._position = { x: p.x, y: p.y }
  }
  setPosition(p: Position): void {
    this.lock.assertEditable()
    this._position = { x: p.x, y: p.y }
    this.onChange()
  }
}
