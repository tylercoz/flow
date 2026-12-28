import { ChangeSignal } from './ChangeSignal'
import type { ComponentDefinition } from './ComponentDefinition'
import type { Diagram } from './Diagram'
import { DomainError } from './DomainError'
import type { ObservableStore } from './ObservableStore'
import type { Resource } from './Resource'
import type { Workspace } from './Workspace'

export class Navigator implements ObservableStore {
  private readonly signal = new ChangeSignal()
  private _path: readonly string[] = []
  // Placement ids to re-enter, nearest first, left by going out of components. Any other move clears it.
  private _forward: readonly string[] = []
  // The top-level Diagram the path starts from.
  private rootId: string
  private readonly workspace: Pick<Workspace, 'root' | 'diagrams'>

  constructor(workspace: Pick<Workspace, 'root' | 'diagrams'>) {
    this.workspace = workspace
    this.rootId = workspace.root.id
  }

  subscribe = this.signal.subscribe
  getVersion = this.signal.getVersion

  // Placement ids only: names are read from the live Resources so renames show at once.
  get path(): readonly string[] {
    return this._path
  }

  // The top-level Diagram being viewed, or the first one if it was deleted.
  get root(): Diagram {
    return this.workspace.diagrams.find((d) => d.diagram.id === this.rootId)?.diagram ?? this.workspace.root
  }

  // Switching Diagram drops the path, since its Placement ids belong to the old one.
  openDiagram(id: string): void {
    if (!this.workspace.diagrams.some((d) => d.diagram.id === id)) throw new DomainError('MISSING_DIAGRAM', 'The diagram no longer exists.')
    this.rootId = id
    this._path = []
    this._forward = []
    this.signal.notify()
  }

  // Jumps to a Level in one notification, so the view never renders a path that belongs to another Diagram.
  goTo(rootId: string, path: readonly string[]): void {
    const previous = { rootId: this.rootId, path: this._path, forward: this._forward }
    this.rootId = rootId
    this._path = path
    this._forward = []
    if (!this.workspace.diagrams.some((d) => d.diagram.id === rootId) || !this.resolvePath()) {
      this.rootId = previous.rootId
      this._path = previous.path
      this._forward = previous.forward
      throw new DomainError('NOT_IN_DIAGRAM', 'That location no longer exists.')
    }
    this.signal.notify()
  }
  trail(): readonly Resource[] {
    const steps = this.resolvePath()
    if (!steps) throw new DomainError('NOT_IN_DIAGRAM', 'Path placement no longer exists.')
    return steps.map((s) => s.resource)
  }

  get current(): Diagram {
    const steps = this.resolvePath()
    if (!steps) throw new DomainError('NOT_IN_DIAGRAM', 'Path placement no longer exists.')
    return steps.length === 0 ? this.root : steps[steps.length - 1].diagram
  }

  // The component whose Level is shown, or null at the root.
  get currentComponent(): ComponentDefinition | null {
    const steps = this.resolvePath()
    if (!steps) throw new DomainError('NOT_IN_DIAGRAM', 'Path placement no longer exists.')
    return steps.length === 0 ? null : steps[steps.length - 1].resource.definition
  }
  // The Level above the one shown and the Placement id of the component being viewed, or null at the root.
  parent(): { diagram: Diagram; componentPlacementId: string } | null {
    const steps = this.resolvePath()
    if (!steps) throw new DomainError('NOT_IN_DIAGRAM', 'Path placement no longer exists.')
    if (steps.length === 0) return null
    return { diagram: steps.length === 1 ? this.root : steps[steps.length - 2].diagram, componentPlacementId: this._path[this._path.length - 1] }
  }
  open(placementId: string): void {
    const current = this.current
    if (!current.placement(placementId)) {
      throw new DomainError('NOT_IN_DIAGRAM', 'Placement is not in the current diagram.')
    }
    if (!current.resourceOf(placementId)?.definition) {
      throw new DomainError('NOT_A_COMPONENT', 'Only a component can be opened.')
    }
    // Re-entering the component just left keeps the rest of the forward trail.
    this._forward = this._forward[0] === placementId ? this._forward.slice(1) : []
    this._path = [...this._path, placementId]
    this.signal.notify()
  }
  get canGoBack(): boolean {
    return this._path.length > 0
  }
  get canGoForward(): boolean {
    return this._forward.length > 0
  }
  // Goes out one level.
  back(): void {
    if (this.canGoBack) this.navigateTo(this._path.length - 1)
  }
  // Goes back into the component last left. A component deleted since then drops the trail.
  forward(): void {
    const next = this._forward[0]
    if (next === undefined) return
    try {
      this.open(next)
    } catch (e) {
      if (!(e instanceof DomainError)) throw e
      this._forward = []
      this.signal.notify()
    }
  }

  // Called after the Workspace content is replaced. Falls back to the first Diagram if the viewed one is gone, and
  // otherwise to the nearest level that still exists, so removing a nested component leaves you at its parent.
  reconcile(): void {
    if (!this.workspace.diagrams.some((d) => d.diagram.id === this.rootId)) {
      this.rootId = this.workspace.root.id
      this._path = []
      this._forward = []
      this.signal.notify()
      return
    }
    const kept = this.resolvableDepth()
    if (kept === this._path.length) return
    this._path = this._path.slice(0, kept)
    this._forward = []
    this.signal.notify()
  }
  // How many leading path ids still lead into a component.
  private resolvableDepth(): number {
    let diagram = this.root
    for (let i = 0; i < this._path.length; i++) {
      const definition = diagram.resourceOf(this._path[i])?.definition
      if (!definition) return i
      diagram = definition.diagram
    }
    return this._path.length
  }

  // Index 0 is the root; index i keeps the first i path elements.
  navigateTo(index: number): void {
    if (!Number.isInteger(index) || index < 0 || index > this._path.length) {
      throw new RangeError(`Index ${index} is outside the path.`)
    }
    if (index === this._path.length) return
    this._forward = [...this._path.slice(index), ...this._forward]
    this._path = this._path.slice(0, index)
    this.signal.notify()
  }

  // Undefined when an id on the path no longer exists.
  private resolvePath(): { resource: Resource; diagram: Diagram }[] | undefined {
    const steps: { resource: Resource; diagram: Diagram }[] = []
    let diagram = this.root
    for (const id of this._path) {
      const resource = diagram.resourceOf(id)
      if (!resource?.definition) return undefined
      diagram = resource.definition.diagram
      steps.push({ resource, diagram })
    }
    return steps
  }
}
