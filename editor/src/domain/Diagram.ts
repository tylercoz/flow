import { DomainError } from './DomainError'
import type { EditLock } from './EditLock'
import type { IdGenerator } from './IdGenerator'
import { Link } from './Link'
import { checkLink } from './LinkRules'
import { FrameMembership, type NodeBox } from './Geometry'
import type { Position, Size } from './NodeBounds'
import { portNodeHandleIds, type PortRole } from './Port'
import { Placement } from './Placement'
import type { Resource } from './Resource'
import { SIDE_PORTS, type HandleRole } from './ResourceKinds'
import { Shape, type ShapeKind } from './Shape'
import { DEFAULT_VIEWPORT, type Viewport } from './Viewport'

// Supplied by the Workspace so every Diagram shares one id source, one change signal and one cycle rule.
export type ResourceLookup = { get(id: string): Resource | undefined }
export type DiagramContext = {
  ids: IdGenerator
  onChange: () => void
  resources: ResourceLookup
  wouldCreateCycle: (target: Diagram, resourceId: string) => boolean
  // Deletes Resources that no Diagram places any more; called after Placements are removed.
  pruneOrphans: () => void
  lock: EditLock
  // Silent, so a node's Annotations go in the same undo step as the node.
  annotations: { removeTarget(id: string): void }
}

// The component whose ports this Diagram shows as nodes.
export type PortOwner = { portRole(id: string): PortRole | undefined }
export class Diagram {
  readonly id: string
  private readonly ctx: DiagramContext
  private _viewport: Viewport
  private _links: Link[]
  private _placements: Placement[]
  private _shapes: Shape[]
  // Null for the root, which has no ports. Set once by the ComponentDefinition that owns this Diagram.
  private portOwner: PortOwner | null = null

  // Initial content lets Workspace.restore rebuild a stored Diagram without generating new ids.
  constructor(
    id: string,
    ctx: DiagramContext,
    viewport: Viewport = DEFAULT_VIEWPORT,
    links: readonly Link[] = [],
    placements: readonly Placement[] = [],
    shapes: readonly Shape[] = [],
  ) {
    this.id = id
    this.ctx = ctx
    this._viewport = { ...viewport }
    this._links = [...links]
    this._placements = [...placements]
    this._shapes = [...shapes]
  }

  get viewport(): Readonly<Viewport> {
    return this._viewport
  }
  get links(): readonly Link[] {
    return this._links
  }
  get placements(): readonly Placement[] {
    return this._placements
  }

  get shapes(): readonly Shape[] {
    return this._shapes
  }
  placement(id: string): Placement | undefined {
    return this._placements.find((p) => p.id === id)
  }

  shape(id: string): Shape | undefined {
    return this._shapes.find((s) => s.id === id)
  }
  resourceOf(placementId: string): Resource | undefined {
    const placement = this.placement(placementId)
    return placement && this.ctx.resources.get(placement.resourceId)
  }

  attachPortOwner(owner: PortOwner): void {
    this.portOwner = owner
  }
  setViewport(v: Viewport): void {
    this.ctx.lock.assertEditable()
    this._viewport = { x: v.x, y: v.y, zoom: v.zoom }
    this.ctx.onChange()
  }

  addPlacement(resourceId: string, position: Position): Placement {
    this.ctx.lock.assertEditable()
    if (!this.ctx.resources.get(resourceId)) throw new DomainError('MISSING_RESOURCE', 'The resource no longer exists.')
    if (this.ctx.wouldCreateCycle(this, resourceId)) {
      throw new DomainError('REFERENCE_CYCLE', 'A component cannot contain itself, directly or through other components.')
    }
    const placement = new Placement(this.ctx.ids.next(), resourceId, position, this.ctx.onChange, undefined, this.ctx.lock)
    this._placements.push(placement)
    this.ctx.onChange()
    return placement
  }

  // One change for the whole batch, so align, distribute and snap are a single undo step.
  moveNodes(positions: ReadonlyMap<string, Position>): void {
    this.ctx.lock.assertEditable()
    const nodes = [...positions.keys()].map((id) => this.placement(id) ?? this.shape(id))
    if (nodes.some((n) => !n)) throw new DomainError('NOT_IN_DIAGRAM', 'Every moved node must be in this diagram.')
    let i = 0
    for (const p of positions.values()) nodes[i++]!.setPositionSilently(p)
    this.ctx.onChange()
  }

  // Call after a drop. Each node joins the smallest frame holding its centre and no other, so nested frames don't both claim it.
  // One notification, and none when no membership changed.
  refreshFrames(sizeOf: (nodeId: string) => Size): void {
    this.ctx.lock.assertEditable()
    const nodes = [...this._placements, ...this._shapes].map((n) => ({ id: n.id, x: n.position.x, y: n.position.y, ...sizeOf(n.id) }))
    const frames = nodes.filter((n) => this.shape(n.id)?.kind === 'frame')
    const area = (f: NodeBox) => f.width * f.height
    const owner = new Map<string, NodeBox>()
    for (const f of frames) {
      for (const id of FrameMembership.membersAt(f, nodes)) {
        const current = owner.get(id)
        if (!current || area(f) < area(current)) owner.set(id, f)
      }
    }
    let changed = false
    for (const f of frames) {
      const members = nodes.filter((n) => owner.get(n.id) === f).map((n) => n.id)
      const shape = this.shape(f.id)!
      if (members.length === shape.members.length && members.every((id, i) => id === shape.members[i])) continue
      shape.setMembersSilently(members)
      changed = true
    }
    if (changed) this.ctx.onChange()
  }
  addShape(kind: ShapeKind, name: string, position: Position): Shape {
    this.ctx.lock.assertEditable()
    const shape = new Shape(this.ctx.ids.next(), kind, name, position, this.ctx.onChange, undefined, this.ctx.lock)
    this._shapes.push(shape)
    this.ctx.onChange()
    return shape
  }
  // A Shape belongs to this Diagram alone, so nothing else needs pruning.
  removeShape(id: string): void {
    this.ctx.lock.assertEditable()
    if (!this.shape(id)) throw new DomainError('NOT_IN_DIAGRAM', 'Shape is not in this diagram.')
    this.dropNode(id)
    this.ctx.onChange()
  }
  // The Placement and its Links go; the Resource goes too when this was its last Placement.
  removePlacement(id: string): void {
    this.ctx.lock.assertEditable()
    if (!this.placement(id)) throw new DomainError('NOT_IN_DIAGRAM', 'Placement is not in this diagram.')
    this.dropNode(id)
    this.ctx.pruneOrphans()
    this.ctx.onChange()
  }

  // No notification: Workspace.removeResource visits every Diagram and notifies once.
  dropPlacementsOf(resourceId: string): void {
    for (const p of this._placements.filter((p) => p.resourceId === resourceId)) this.dropNode(p.id)
  }

  // No notification, for the same reason as dropPlacementsOf. Removes Links on ports of the Resource
  // that are not in keptIds, so Workspace.setPorts can prune every Diagram in one undo step.
  dropLinksOnPorts(resourceId: string, field: 'inputs' | 'outputs', keptIds: ReadonlySet<string>): void {
    const ofResource = new Set(this._placements.filter((p) => p.resourceId === resourceId).map((p) => p.id))
    // A side handle is not a port, so a port-less Link survives any port edit.
    const kept = (id: string) => keptIds.has(id) || (SIDE_PORTS as readonly string[]).includes(id)
    this._links = this._links.filter((l) =>
      field === 'outputs' ? !ofResource.has(l.sourceId) || kept(l.sourcePortId) : !ofResource.has(l.targetId) || kept(l.targetPortId),
    )
  }

  // Links that end on a Placement of the Resource with a handle the new kind does not have.
  linksOutsideHandles(resourceId: string, source: readonly string[], target: readonly string[]): Link[] {
    const ofResource = new Set(this._placements.filter((p) => p.resourceId === resourceId).map((p) => p.id))
    return this._links.filter(
      (l) => (ofResource.has(l.sourceId) && !source.includes(l.sourcePortId)) || (ofResource.has(l.targetId) && !target.includes(l.targetPortId)),
    )
  }
  // No notification: Workspace.transformResource notifies once.
  dropLinks(links: readonly Link[]): void {
    this._links = this._links.filter((l) => !links.includes(l))
  }

  countPlacementsOf(resourceId: string): { placements: number; links: number } {
    const ids = this._placements.filter((p) => p.resourceId === resourceId).map((p) => p.id)
    return { placements: ids.length, links: this._links.filter((l) => ids.some((id) => touches(l, id))).length }
  }

  // One change for the whole batch, so a paste is a single undo step.
  addAll(placements: readonly Placement[], links: readonly Link[], shapes: readonly Shape[] = []): void {
    this.ctx.lock.assertEditable()
    this._placements.push(...placements)
    this._shapes.push(...shapes)
    this._links.push(...links)
    this.ctx.onChange()
  }

  addLink(sourceId: string, targetId: string, sourcePortId: string, targetPortId: string): Link {
    this.ctx.lock.assertEditable()
    if (sourceId === targetId) throw new DomainError('SELF_LINK', 'A node cannot be linked to itself.')
    const sourceHandles = this.handlesOf(sourceId, 'source')
    const targetHandles = this.handlesOf(targetId, 'target')
    if (!sourceHandles || !targetHandles) throw new DomainError('NOT_IN_DIAGRAM', 'Both nodes must be in the same diagram.')
    const failure = checkLink(sourceHandles, sourcePortId, targetHandles, targetPortId)
    if (failure) throw new DomainError(failure.code, failure.message)
    const link = new Link(this.ctx.ids.next(), '', this.ctx.onChange, sourceId, targetId, sourcePortId, targetPortId, [], this.ctx.lock)
    this._links.push(link)
    this.ctx.onChange()
    return link
  }

  removeLink(id: string): void {
    this.ctx.lock.assertEditable()
    if (!this._links.some((l) => l.id === id)) throw new DomainError('NOT_IN_DIAGRAM', 'Link is not in this diagram.')
    this._links = this._links.filter((l) => l.id !== id)
    this.ctx.onChange()
  }

  // No notification, like dropLinksOnPorts: Workspace.setPorts drops the Links of removed port nodes in its own single change.
  dropLinksOfNodes(ids: ReadonlySet<string>): void {
    this._links = this._links.filter((l) => !ids.has(l.sourceId) && !ids.has(l.targetId))
  }
  // A node id is a Placement id, a Shape id or a port id of the owning component; undefined when it is none of them.
  private handlesOf(nodeId: string, role: HandleRole): readonly string[] | undefined {
    const resource = this.resourceOf(nodeId)
    if (resource) return resource.handleIds(role)
    const shape = this.shape(nodeId)
    // A frame only groups nodes, so no Link may end on it.
    if (shape) return shape.kind === 'frame' ? [] : SIDE_PORTS
    const portRole = this.portOwner?.portRole(nodeId)
    return portRole && portNodeHandleIds(portRole, role)
  }
  private dropNode(id: string): void {
    this._placements = this._placements.filter((p) => p.id !== id)
    this._shapes = this._shapes.filter((s) => s.id !== id)
    for (const s of this._shapes) if (s.members.includes(id)) s.setMembersSilently(s.members.filter((m) => m !== id))
    this._links = this._links.filter((l) => !touches(l, id))
    this.ctx.annotations.removeTarget(id)
  }
}

function touches(link: Link, nodeId: string): boolean {
  return link.sourceId === nodeId || link.targetId === nodeId
}
