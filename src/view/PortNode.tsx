import { Handle, type NodeProps } from '@xyflow/react'
import { SIDE_PORTS } from '../domain/ResourceKinds'
import { formatType } from '../domain/TypeExpression'
import { portMarks } from './portEdit'
import { useApp } from './AppProvider'
import { SIDE_POSITIONS } from './PlacementNode'
import { useStore } from './useStore'
// A port of the open component, shown as a node so Links can join it to the nodes inside. It is read live from
// the component, so it has no rename, resize or open controls: ports are edited on the component itself.
export function PortNode({ id }: NodeProps) {
  const { navigator, workspace } = useApp()
  useStore(workspace)
  const owner = navigator.currentComponent
  const role = owner?.portRole(id)
  const port = owner?.portOf(id)
  // A variable has no Port: an environment variable's name lives in the workspace catalog, a local one's on the component, and a configuration entry's key and type on its configuration.
  const catalog =
    role === 'environment'
      ? workspace.environmentVariables
      : role === 'local'
        ? (owner?.localVariables ?? [])
        : role === 'exception'
          ? workspace.exceptions
          : role === 'log'
            ? workspace.logChannels
            : []
  const portId = owner?.portPlacement(id)?.portId
  const entry = role === 'configuration' ? owner?.configurationEntries().find((e) => e.id === portId) : undefined
  const variable = entry ? { name: entry.key } : catalog.find((v) => v.id === portId)
  if (!role || !(port || variable)) return null
  // Only ports, configuration entries and local variables carry types.
  const typed = (port ?? entry ?? variable) as { typeIds?: readonly string[]; nullable?: boolean } | undefined
  const typeName = formatType({ typeIds: typed?.typeIds ?? [], nullable: !!typed?.nullable }, (id) => workspace.types.find((t) => t.id === id)?.name)
  return (
    <div className={`placement-node port-node ${role}-port-node`}>
      <div className="placement-text">
        <span className="placement-name">{port ? port.name + portMarks(port) : variable?.name}</span>
        {typeName && <span className="placement-type">{typeName}</span>}
      </div>
      {SIDE_PORTS.map((side) =>
        role === 'local' ? (
          // A local variable is written and read. Same overlap as ResourceBody: source last, so a drag starts a Link.
          <span key={side}>
            <Handle id={side} type="target" position={SIDE_POSITIONS[side]} />
            <Handle id={side} type="source" position={SIDE_POSITIONS[side]} />
          </span>
        ) : (
          // An input or other variable starts Links and an output ends them, so each node offers only the matching Handle type.
          <Handle key={side} id={side} type={role === 'output' || role === 'exception' || role === 'log' ? 'target' : 'source'} position={SIDE_POSITIONS[side]} />
        ),
      )}
    </div>
  )
}
