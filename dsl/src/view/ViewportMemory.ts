import type { Viewport } from '../domain/Viewport'
// Where the user left each diagram's pan and zoom. Diagram ids come from names, so this survives an edit of the text.
export class ViewportMemory {
  private readonly saved = new Map<string, Viewport>()
  get(diagramId: string): Viewport | undefined {
    return this.saved.get(diagramId)
  }
  set(diagramId: string, viewport: Viewport): void {
    this.saved.set(diagramId, { x: viewport.x, y: viewport.y, zoom: viewport.zoom })
  }
}
