import { Handle, Position } from '@xyflow/react'
import type { ComponentDefinition } from '../domain/ComponentDefinition'
import type { Workspace } from '../domain/Workspace'
// The component's Exceptions and Log Channels, one output row each. They are edited in the definition dialog,
// so unlike PortList the rows carry no editing controls.
export function ChannelList({ definition, workspace }: { definition: ComponentDefinition; workspace: Workspace }) {
  const rows = [
    ...definition.exceptionIds.map((id) => ({ id, kind: 'exception', name: workspace.exceptions.find((e) => e.id === id)?.name ?? '' })),
    ...definition.logIds.map((id) => ({ id, kind: 'log', name: workspace.logChannels.find((l) => l.id === id)?.name ?? '' })),
  ]
  if (rows.length === 0) return null
  return (
    <ul className="component-ports channel-ports" aria-label="Exceptions and log channels">
      {rows.map((r) => (
        <li key={r.id} className={`port-${r.kind}`}>
          <Handle id={r.id} type="source" position={Position.Right} />
          {r.name}
        </li>
      ))}
    </ul>
  )
}
