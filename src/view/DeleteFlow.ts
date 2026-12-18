import { ChangeSignal } from '../domain/ChangeSignal'
import type { Diagram } from '../domain/Diagram'
import type { ObservableStore } from '../domain/ObservableStore'
import type { ResourceImpact, Workspace } from '../domain/Workspace'
import { DeletePolicy } from './DeletePolicy'

export type DeleteTarget = { kind: 'link' | 'placement' | 'shape' | 'resource'; id: string }

// 'selection' counts are totals of a batch (placements = nodes); 'resource' counts describe one Resource's cascade.
export type PendingDelete = { readonly counts: ResourceImpact; readonly scope: 'resource' | 'selection'; run(): void }

// Single path for deleting a selection, shared by the Delete key, the canvas and the Inspector.
// Kept free of React so the confirm-before-delete rule is testable without a DOM.
export class DeleteFlow implements ObservableStore {
  private readonly signal = new ChangeSignal()
  private _pending: PendingDelete | null = null

  private readonly workspace: Workspace

  // Lets the caller make a batch one undo step; the Workspace itself has no notion of History.
  private readonly runGrouped: (fn: () => void) => void
  constructor(workspace: Workspace, runGrouped: (fn: () => void) => void = (fn) => fn()) {
    this.workspace = workspace
    this.runGrouped = runGrouped
  }

  subscribe = this.signal.subscribe
  getVersion = this.signal.getVersion

  get pending(): PendingDelete | null {
    return this._pending
  }

  request(diagram: Diagram, target: DeleteTarget): void {
    switch (target.kind) {
      case 'link':
        diagram.removeLink(target.id)
        return
      case 'placement':
        // The Resource goes with its last Placement; the Placement is one node, so no confirmation.
        diagram.removePlacement(target.id)
        return
      case 'shape':
        diagram.removeShape(target.id)
        return
      case 'resource': {
        const counts = this.workspace.resourceImpact(target.id)
        this._pending = { counts, scope: 'resource', run: () => this.workspace.removeResource(target.id) }
        this.signal.notify()
        return
      }
    }
  }

  // Deletes the whole selection as one undo step, asking first when DeletePolicy says it is risky.
  requestMany(diagram: Diagram, targets: readonly DeleteTarget[]): void {
    if (targets.length === 0) return
    const contents = this.contentsLost(diagram, targets)
    const run = () => this.runGrouped(() => targets.forEach((t) => this.perform(diagram, t)))
    if (!DeletePolicy.needsConfirmation(targets, (t) => contents.get(t)?.nodes ?? 0)) {
      run()
      return
    }
    this._pending = { counts: this.totals(diagram, targets, contents), scope: 'selection', run }
    this.signal.notify()
  }

  private perform(diagram: Diagram, target: DeleteTarget): void {
    switch (target.kind) {
      case 'link':
        return diagram.removeLink(target.id)
      case 'placement':
        return diagram.removePlacement(target.id)
      case 'shape':
        return diagram.removeShape(target.id)
      case 'resource':
        return this.workspace.removeResource(target.id)
    }
  }

  // A component's contents go only with its last placement, so it is charged to one target of that Resource.
  private contentsLost(diagram: Diagram, targets: readonly DeleteTarget[]): Map<DeleteTarget, { nodes: number; links: number }> {
    const byResource = new Map<string, DeleteTarget[]>()
    for (const t of targets) {
      const resourceId = t.kind === 'placement' ? diagram.placement(t.id)?.resourceId : undefined
      if (resourceId) byResource.set(resourceId, [...(byResource.get(resourceId) ?? []), t])
    }
    const lost = new Map<DeleteTarget, { nodes: number; links: number }>()
    for (const [resourceId, ts] of byResource) {
      const impact = this.workspace.resourceImpact(resourceId)
      if (impact.contents && impact.contents.nodes > 0 && impact.placements === ts.length) lost.set(ts[0], impact.contents)
    }
    return lost
  }

  private totals(diagram: Diagram, targets: readonly DeleteTarget[], contents: Map<DeleteTarget, { nodes: number; links: number }>): ResourceImpact {
    const nodeIds = new Set(targets.filter((t) => t.kind === 'placement' || t.kind === 'shape').map((t) => t.id))
    const linkIds = new Set(targets.filter((t) => t.kind === 'link').map((t) => t.id))
    diagram.links.filter((l) => nodeIds.has(l.sourceId) || nodeIds.has(l.targetId)).forEach((l) => linkIds.add(l.id))
    const inner = [...contents.values()]
    const totals: ResourceImpact = { placements: nodeIds.size, links: linkIds.size }
    return inner.length
      ? { ...totals, contents: { nodes: inner.reduce((n, c) => n + c.nodes, 0), links: inner.reduce((n, c) => n + c.links, 0) } }
      : totals
  }

  confirm(): void {
    const pending = this._pending
    if (!pending) return
    this._pending = null
    pending.run()
    this.signal.notify()
  }

  cancel(): void {
    if (!this._pending) return
    this._pending = null
    this.signal.notify()
  }
}
