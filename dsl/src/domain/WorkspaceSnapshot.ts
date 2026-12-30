import type { Annotation } from './Annotation'
import type { Position, Size } from './NodeBounds'
import type { ConfigEntry } from './ConfigEntry'
import type { DataType } from './DataType'
import type { Port } from './Port'
import type { EnvironmentVariable } from './EnvironmentVariable'
import type { ExceptionType } from './ExceptionType'
import type { LogChannel } from './LogChannel'
import type { LocalVariable } from './LocalVariable'
import type { ResourceKind } from './ResourceKinds'
import type { ShapeKind } from './Shape'
import type { E2eInfo, TestBlock } from './TestBlock'
import type { Viewport } from './Viewport'

export type AnnotationDto = Annotation
// Plain data only, so persistence can depend on the domain without the reverse.
export type LinkDto = {
  id: string
  name: string
  sourceId: string
  targetId: string
  sourcePortId: string
  targetPortId: string
  // Optional, like PlacementDto.size, so data saved before bend points existed still loads.
  waypoints?: Position[]
}

export type PortPlacementDto = { id: string; portId: string; position: Position | null }
// The state only a component Resource has. Position and size belong to each Placement.
export type ComponentDto = {
  inputs: Port[]
  outputs: Port[]
  // Every port has at least one entry. A null position means the port's default slot.
  portNodes: PortPlacementDto[]
  notes: string
  exceptionIds: string[]
  // Optional so data saved before logs existed still loads, as empty.
  logIds?: string[]
  environmentVariableIds: string[]
  // Ids of configuration Resources. Optional so data saved before it existed still loads, as empty.
  configurationIds?: string[]
  // Named only inside this component, so they have no workspace catalog.
  localVariables: LocalVariable[]
  diagram: DiagramDto
}

// `size` is optional so data saved before resizing existed still loads.
export type PlacementDto = {
  id: string
  resourceId: string
  position: Position
  size?: Size
}

// A Shape lives in one Diagram and has no Resource behind it.
export type ShapeDto = {
  id: string
  kind: ShapeKind
  name: string
  position: Position
  size?: Size
  // Frames only; ids of nodes in the same Diagram. Omitted when empty.
  members?: string[]
}
export type ResourceDto = {
  id: string
  kind: ResourceKind
  name: string
  typeId: string | null
  // Only a repository has one. Optional so data saved before it existed still loads.
  remote?: string
  // Only an artifact or configuration has one. Optional so data saved before it existed still loads.
  format?: string
  // Only a configuration has them. Optional so data saved before it existed still loads.
  entries?: ConfigEntry[]
  // Omitted when empty or false, so data saved before these existed still loads.
  note?: string
  // Only an artifact or input-object has one.
  example?: string
  // Only a configuration has it.
  showPreview?: boolean
  // Only a component has it.
  importedFrom?: string
  // Only a directory has a path. Omitted when empty, so data saved before it existed still loads.
  path?: string
  // Only a directory or library has them. Omitted when empty.
  members?: string[]
  // Unit tests, any kind. Omitted when empty, so data saved before it existed still loads.
  tests?: TestBlock[]
  component: ComponentDto | null
}

export type DiagramDto = {
  id: string
  viewport: Viewport
  placements: PlacementDto[]
  // Optional so data saved before shapes existed still loads.
  shapes?: ShapeDto[]
  links: LinkDto[]
}

// A top-level Diagram. Component Levels are named by their component, so only these carry a name.
// e2e marks an end-to-end test diagram; omitted for an ordinary one, so older data loads as ordinary.
export type NamedDiagramDto = { name: string; diagram: DiagramDto; e2e?: E2eInfo }
export type ProjectDto = {
  name: string
  description: string
  // ISO 8601 timestamps. `updatedAt` is when the project was last saved to a file.
  createdAt: string
  updatedAt: string
}
// One constant so the serializer, the snapshot and the Project details dialog cannot disagree.
export const SCHEMA_VERSION = 18
export type WorkspaceSnapshot = {
  schemaVersion: typeof SCHEMA_VERSION
  project: ProjectDto
  types: DataType[]
  exceptions: ExceptionType[]
  // Optional: saves from before Log Channels have none, and load as empty.
  logs?: LogChannel[]
  environmentVariables: EnvironmentVariable[]
  resources: ResourceDto[]
  // At least one; the first is the one shown on start.
  diagrams: NamedDiagramDto[]
  // Optional: saves from before Annotations have none, and load as empty. Written only when non-empty.
  annotations?: AnnotationDto[]
}
