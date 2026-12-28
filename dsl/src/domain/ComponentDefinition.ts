import type { ConfigEntry } from './ConfigEntry'
import type { Diagram, ResourceLookup } from './Diagram'
import { EditLock } from './EditLock'
import { DomainError } from './DomainError'
import { SideChannel } from './SideChannel'
import type { IdGenerator } from './IdGenerator'
import type { LocalVariable, NewLocalVariable } from './LocalVariable'
import type { Position } from './NodeBounds'
import type { Port, PortPlacement, PortRole } from './Port'
import type { ComponentDto } from './WorkspaceSnapshot'

const copyPorts = (ports: readonly Port[]): Port[] => ports.map((p) => ({ ...p }))
const copyPlacement = (n: PortPlacement): PortPlacement => ({ id: n.id, portId: n.portId, position: n.position && { x: n.position.x, y: n.position.y } })

// The state only a component Resource has. Shared by every Placement of that Resource.
export class ComponentDefinition {
  readonly diagram: Diagram
  private _inputs: Port[]
  private _outputs: Port[]
  // A port may have no node: a new port is hidden until the user chooses to show it.
  private _portPlacements: PortPlacement[]
  private readonly ids: IdGenerator
  private _notes: string
  // Ids into Workspace.exceptions and, for logs, the log catalog (task 8.2).
  private readonly exceptions: SideChannel
  private readonly logs: SideChannel
  // Ids into Workspace.environmentVariables.
  private _environmentVariableIds: string[]
  // Ids of configuration Resources.
  private _configurationIds: string[]
  // Owned by this component, unlike the shared environment variables.
  private _localVariables: LocalVariable[]
  private readonly onChange: () => void

  private readonly lock: EditLock
  // Read live, so an entry edited on a configuration Resource is seen here without copying.
  private readonly resources: ResourceLookup
  constructor(
    diagram: Diagram,
    onChange: () => void,
    ids: IdGenerator,
    initial: Partial<Omit<ComponentDto, 'diagram'>> = {},
    lock: EditLock = new EditLock(),
    resources: ResourceLookup = { get: () => undefined },
  ) {
    this.lock = lock
    this.resources = resources
    this.diagram = diagram
    this.ids = ids
    this._inputs = copyPorts(initial.inputs ?? [])
    this._outputs = copyPorts(initial.outputs ?? [])
    this._portPlacements = (initial.portNodes ?? []).map(copyPlacement)
    this._notes = initial.notes ?? ''
    this.exceptions = new SideChannel('exception', initial.exceptionIds)
    this.logs = new SideChannel('log', initial.logIds)
    this._environmentVariableIds = [...(initial.environmentVariableIds ?? [])]
    this._configurationIds = [...(initial.configurationIds ?? [])]
    this._localVariables = (initial.localVariables ?? []).map((v) => ({ ...v }))
    this.onChange = onChange
    diagram.attachPortOwner(this)
  }

  get inputs(): readonly Port[] {
    return this._inputs
  }

  get outputs(): readonly Port[] {
    return this._outputs
  }

  // Ports must change through Workspace.setPorts, which also removes the Links of removed ports on other Diagrams.
  // The nodes of this component's own Level are handled here so the port, its nodes and their Links change in one notification.
  setPorts(field: 'inputs' | 'outputs', ports: readonly Port[]): void {
    this.lock.assertEditable()
    if (field === 'inputs') this._inputs = copyPorts(ports)
    else this._outputs = copyPorts(ports)
    this.syncPortPlacements()
    this.onChange()
  }
  // Never creates a node: a port is shown only when the user adds it. The nodes of a removed port go with their Links.
  // Does not notify, so callers that change several things can notify once.
  private syncPortPlacements(): void {
    const live = this.livePortIds()
    const gone = new Set(this._portPlacements.filter((n) => !live.has(n.portId)).map((n) => n.id))
    this._portPlacements = this._portPlacements.filter((n) => !gone.has(n.id))
    this.diagram.dropLinksOfNodes(gone)
  }
  private livePortIds(): Set<string> {
    return new Set(
      [...this._inputs, ...this._outputs]
        .map((p) => p.id)
        .concat(this.exceptions.ids, this.logs.ids, this._environmentVariableIds, this._localVariables.map((v) => v.id), this.configurationEntries().map((e) => e.id)),
    )
  }

  get portPlacements(): readonly PortPlacement[] {
    return this._portPlacements
  }

  portPlacement(id: string): PortPlacement | undefined {
    return this._portPlacements.find((n) => n.id === id)
  }

  // The port a node shows, so a name or type change reaches every node of that port.
  portOf(nodeId: string): Port | undefined {
    const portId = this.portPlacement(nodeId)?.portId
    return [...this._inputs, ...this._outputs].find((p) => p.id === portId)
  }

  portRole(nodeId: string): PortRole | undefined {
    const portId = this.portPlacement(nodeId)?.portId
    if (this._inputs.some((p) => p.id === portId)) return 'input'
    if (this._outputs.some((p) => p.id === portId)) return 'output'
    if (this.exceptions.ids.includes(portId ?? '')) return 'exception'
    if (this.logs.ids.includes(portId ?? '')) return 'log'
    if (this._environmentVariableIds.includes(portId ?? '')) return 'environment'
    if (this._localVariables.some((v) => v.id === portId)) return 'local'
    return this.configurationEntries().some((e) => e.id === portId) ? 'configuration' : undefined
  }

  setPortPlacementPosition(id: string, p: Position): void {
    this.lock.assertEditable()
    const node = this.portPlacement(id)
    if (!node) throw new DomainError('NOT_IN_DIAGRAM', 'Port node is not in this diagram.')
    node.position = { x: p.x, y: p.y }
    this.onChange()
  }

  // One notification for the batch, so a paste is a single undo step.
  addPortPlacements(items: readonly { portId: string; position: Position }[]): PortPlacement[] {
    this.lock.assertEditable()
    const known = this.livePortIds()
    if (items.some((i) => !known.has(i.portId))) throw new DomainError('INVALID_PORT', 'The port no longer exists.')
    const added = items.map((i) => ({ id: this.ids.next(), portId: i.portId, position: { x: i.position.x, y: i.position.y } }))
    this._portPlacements.push(...added)
    if (added.length > 0) this.onChange()
    return added
  }

  // All or nothing. Removing a port's last node hides the port, which drops its Links.
  removePortPlacements(ids: readonly string[]): void {
    this.lock.assertEditable()
    const gone = new Set(ids)
    if (gone.size === 0) return
    for (const id of gone) {
      if (!this.portPlacement(id)) throw new DomainError('NOT_IN_DIAGRAM', 'Port node is not in this diagram.')
    }
    this._portPlacements = this._portPlacements.filter((n) => !gone.has(n.id))
    this.diagram.dropLinksOfNodes(gone)
    this.onChange()
  }

  get notes(): string {
    return this._notes
  }

  setNotes(notes: string): void {
    this.lock.assertEditable()
    this._notes = notes
    this.onChange()
  }

  get environmentVariableIds(): readonly string[] {
    return this._environmentVariableIds
  }

  setEnvironmentVariables(ids: readonly string[]): void {
    this.lock.assertEditable()
    this._environmentVariableIds = [...new Set(ids)]
    this.syncPortPlacements()
    this.onChange()
  }

  // Does not notify, for the same reason as dropException.
  dropEnvironmentVariable(id: string): void {
    this._environmentVariableIds = this._environmentVariableIds.filter((v) => v !== id)
    this.syncPortPlacements()
  }

  get configurationIds(): readonly string[] {
    return this._configurationIds
  }
  // Every entry of every listed configuration, in listing order; each is a port node that only starts Links.
  configurationEntries(): ConfigEntry[] {
    return this._configurationIds.flatMap((id) => this.resources.get(id)?.entries ?? [])
  }
  setConfigurations(ids: readonly string[]): void {
    this.lock.assertEditable()
    this._configurationIds = [...new Set(ids)]
    this.syncPortPlacements()
    this.onChange()
  }
  // Does not notify, for the same reason as dropException.
  dropConfiguration(id: string): void {
    this._configurationIds = this._configurationIds.filter((c) => c !== id)
    this.syncPortPlacements()
  }
  // For when a listed configuration's entries change. Does not notify: Workspace.setConfigEntries notifies once.
  syncConfigurationPorts(): void {
    this.syncPortPlacements()
  }
  get localVariables(): readonly LocalVariable[] {
    return this._localVariables
  }

  // Replaces the whole list, like setPorts. A removed variable takes its nodes and their Links with it.
  setLocalVariables(variables: readonly NewLocalVariable[]): void {
    this.lock.assertEditable()
    this._localVariables = variables.map((v) => ({ ...v, id: v.id ?? this.ids.next() }))
    this.syncPortPlacements()
    this.onChange()
  }

  get exceptionIds(): readonly string[] {
    return this.exceptions.ids
  }
  setExceptions(ids: readonly string[]): void {
    this.lock.assertEditable()
    this.exceptions.set(ids)
    this.syncPortPlacements()
    this.onChange()
  }
  // Does not notify: Workspace.removeException touches many definitions and must notify once,
  // because History records one undo step per notification.
  dropException(id: string): void {
    this.exceptions.drop(id)
    this.syncPortPlacements()
  }
  get logIds(): readonly string[] {
    return this.logs.ids
  }
  setLogs(ids: readonly string[]): void {
    this.lock.assertEditable()
    this.logs.set(ids)
    this.syncPortPlacements()
    this.onChange()
  }
  // Does not notify, for the same reason as dropException.
  dropLog(id: string): void {
    this.logs.drop(id)
    this.syncPortPlacements()
  }
}
