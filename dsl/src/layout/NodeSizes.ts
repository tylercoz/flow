import { ChangeSignal } from '../domain/ChangeSignal'
import type { Size } from '../domain/NodeBounds'
import type { ObservableStore } from '../domain/ObservableStore'
import type { LayoutNodeKind } from './LayoutGraph'
// What a node of each kind is assumed to measure until the chart has rendered it.
export const DEFAULT_SIZES: Record<LayoutNodeKind, Size> = {
  placement: { width: 200, height: 100 },
  box: { width: 160, height: 70 },
  diamond: { width: 180, height: 110 },
  frame: { width: 320, height: 200 },
  port: { width: 160, height: 56 },
}
// Where a link attaches on a rendered node: the handle's centre, relative to the node's top-left corner.
export type HandleSpot = { id: string; type: 'source' | 'target'; side: 'left' | 'right' | 'top' | 'bottom'; x: number; y: number }
export interface SizeSource {
  sizeOf(id: string, kind: LayoutNodeKind): Size
  // Empty until the node has rendered.
  handlesOf(id: string): readonly HandleSpot[]
}
// The rendered size of each node, reported by the chart. A node's content fixes its size, so layout needs the
// measured value, and a changed size means the layout is out of date.
export class NodeSizes implements ObservableStore, SizeSource {
  private readonly signal = new ChangeSignal()
  private readonly measured = new Map<string, Size>()
  private readonly handles = new Map<string, readonly HandleSpot[]>()
  subscribe = this.signal.subscribe
  getVersion = this.signal.getVersion
  sizeOf(id: string, kind: LayoutNodeKind): Size {
    return this.measured.get(id) ?? DEFAULT_SIZES[kind]
  }
  handlesOf(id: string): readonly HandleSpot[] {
    return this.handles.get(id) ?? []
  }
  // Notifies only when the size or a handle really changed, so the chart's own re-measuring does not loop.
  report(id: string, size: Size, handles: readonly HandleSpot[] = this.handlesOf(id)): void {
    const known = this.measured.get(id)
    const key = (h: readonly HandleSpot[]) => h.map((s) => `${s.type}:${s.id}:${s.side}:${Math.round(s.x)}:${Math.round(s.y)}`).join('|')
    if (known && Math.round(known.width) === Math.round(size.width) && Math.round(known.height) === Math.round(size.height) && key(handles) === key(this.handlesOf(id))) return
    this.measured.set(id, { width: size.width, height: size.height })
    this.handles.set(id, handles)
    this.signal.notify()
  }
}
