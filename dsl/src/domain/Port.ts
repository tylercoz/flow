import type { Position } from './NodeBounds'
import { SIDE_PORTS, type HandleRole } from './ResourceKinds'
// Empty typeIds means the port has no type yet; `nullable` is omitted when false, like the flags below. The id lets a Link keep its endpoint when ports are renamed or removed.
// `multiple` marks an input that takes several arguments and `optional` one that may be left unfed. Both are
// omitted when false, so data saved before they existed still loads and round-trips unchanged. No Link rule reads them.
// `validation` is free text describing what values the port accepts; it is omitted when empty.
export type Port = { id: string; name: string; typeIds: string[]; nullable?: boolean; multiple?: boolean; optional?: boolean; validation?: string }
// An environment variable, local variable or configuration entry of the component is a port that only feeds, like an input, and is never visible outside.
// An exception or log channel is a port that only receives Links, like an output.
export type PortRole = 'input' | 'output' | 'environment' | 'local' | 'configuration' | 'exception' | 'log'
// One node that shows a port on its component's Level. It holds no name or type, so a port with several nodes
// cannot drift. A null position means the default slot, which the view derives from the port's order.
export type PortPlacement = { id: string; portId: string; position: Position | null }
// Inside a component an input, environment or configuration port feeds the Links that start there, an output port receives Links that end there, and a local variable does both.
export function portNodeHandleIds(portRole: PortRole, linkRole: HandleRole): readonly string[] {
  // A local variable can be written (target) and read (source).
  if (portRole === 'local') return SIDE_PORTS
  const receives = portRole === 'output' || portRole === 'exception' || portRole === 'log'
  return !receives === (linkRole === 'source') ? SIDE_PORTS : []
}
// A port not yet in the model; Workspace.setPorts assigns its id.
export type NewPort = Omit<Port, 'id'> & { id?: string }
