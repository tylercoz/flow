import type { NodeProps } from '@xyflow/react'
import { formatType } from '../domain/TypeExpression'
import { useApp } from './AppProvider'
import { SideHandles } from './PlacementNode'
import { portMarks } from './portMarks'
import { useStore } from './useStore'
// A port of the open component, shown as a node so links can join it to the nodes inside. It is read live from the
// component, which the text defines.
export function PortNode({ id: nodeId, data }: NodeProps) {
  const id = (data.portNodeId as string | undefined) ?? nodeId
  const { project, navigator } = useApp()
  useStore(project)
  const workspace = project.workspace
  const owner = navigator.currentComponent
  const role = owner?.portRole(id)
  const port = owner?.portOf(id)
  // A variable has no Port: an environment variable's name lives in the workspace catalog, a local one's on the component,
  // and a configuration entry's key and type on its configuration.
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
  const typeName = formatType({ typeIds: typed?.typeIds ?? [], nullable: !!typed?.nullable }, (t) => workspace.types.find((x) => x.id === t)?.name)
  const receives = role === 'output' || role === 'exception' || role === 'log'
  return (
    <div className={`placement-node port-node ${role}-port-node`}>
      <div className="placement-text">
        <span className="placement-name">{port ? port.name + portMarks(port) : variable?.name}</span>
        {typeName && <span className="placement-type">{typeName}</span>}
      </div>
      {/* An input or other variable starts links and an output ends them; a local variable does both. */}
      <SideHandles roles={role === 'local' ? 'both' : receives ? 'target' : 'source'} />
    </div>
  )
}
