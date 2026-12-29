import { Handle, Position, type NodeProps } from '@xyflow/react'
import type { Port } from '../domain/Port'
import type { Resource } from '../domain/Resource'
import { SIDE_PORTS } from '../domain/ResourceKinds'
import { formatType } from '../domain/TypeExpression'
import { useApp } from './AppProvider'
import { CONFIG_PREVIEW_LIMIT, previewSummary } from './configPreview'
import { displayName } from './displayName'
import { hasContents } from './hasContents'
import { memberPreview } from './memberPreview'
import { portMarks } from './portMarks'
import { NoteIcon, ResourceIcon } from './resourceIcons'
import { useStore } from './useStore'
export const SIDE_POSITIONS: Record<(typeof SIDE_PORTS)[number], Position> = {
  top: Position.Top,
  right: Position.Right,
  bottom: Position.Bottom,
  left: Position.Left,
}
// The chart is read-only, so a handle only anchors links; it is never offered for a new connection.
export function SideHandles({ roles = 'both' }: { roles?: 'both' | 'source' | 'target' }) {
  return SIDE_PORTS.map((side) => (
    <span key={side}>
      {roles !== 'source' && <Handle id={side} type="target" position={SIDE_POSITIONS[side]} isConnectable={false} />}
      {roles !== 'target' && <Handle id={side} type="source" position={SIDE_POSITIONS[side]} isConnectable={false} />}
    </span>
  ))
}
export function PlacementNode({ id }: NodeProps) {
  const { project, navigator } = useApp()
  useStore(project)
  const resource = navigator.current.resourceOf(id)
  if (!resource) return null
  return resource.definition ? <ComponentBody id={id} resource={resource} /> : <ResourceBody resource={resource} />
}
function ResourceBody({ resource }: { resource: Resource }) {
  const { project } = useApp()
  const workspace = project.workspace
  const isText = resource.kind === 'text'
  const typeName = resource.typeId ? workspace.types.find((t) => t.id === resource.typeId)?.name : undefined
  const summary = resource.entries ? previewSummary(resource.entries, !!resource.showPreview) : undefined
  // Only members that still exist are shown.
  const members = resource.members
    ? memberPreview(
        resource.members.flatMap((m) => {
          const r = workspace.resources.get(m)
          return r ? [displayName(r, workspace.types, 'Unnamed')] : []
        }),
      )
    : undefined
  return (
    <div className={isText ? 'placement-node text-node' : 'placement-node'}>
      {!isText && <ResourceIcon kind={resource.kind} />}
      <div className="placement-text">
        <span className="placement-name">{displayName(resource, workspace.types)}</span>
        {((typeName && resource.name) || resource.format) && (
          <div className="placement-meta">
            {typeName && resource.name && <span className="placement-type">{typeName}</span>}
            {resource.format && <span className="placement-format">{resource.format}</span>}
          </div>
        )}
        {resource.path && <div className="placement-meta">{resource.path}</div>}
        {members && members.shown.length > 0 && (
          <ul className="placement-entries">
            {members.shown.map((name, i) => (
              <li key={i}>
                <span className="entry-key">{name}</span>
              </li>
            ))}
            {members.more > 0 && <li className="entry-more">+{members.more} more</li>}
          </ul>
        )}
        {summary?.kind === 'count' && <div className="placement-meta">{summary.text}</div>}
        {summary?.kind === 'entries' && summary.entries.length > 0 && (
          <ul className="placement-entries">
            {summary.entries.slice(0, CONFIG_PREVIEW_LIMIT).map((e) => (
              <li key={e.id} title={e.note || undefined}>
                <span className="entry-key">{e.key}</span>
              </li>
            ))}
            {summary.entries.length > CONFIG_PREVIEW_LIMIT && <li className="entry-more">+{summary.entries.length - CONFIG_PREVIEW_LIMIT} more</li>}
          </ul>
        )}
      </div>
      {resource.note && <NoteIcon />}
      {!isText && <SideHandles />}
    </div>
  )
}
function ComponentBody({ id, resource }: { id: string; resource: Resource }) {
  const { project, navigator } = useApp()
  const workspace = project.workspace
  const definition = resource.definition!
  const typeOf = (p: Port) => formatType({ typeIds: p.typeIds, nullable: !!p.nullable }, (t) => workspace.types.find((x) => x.id === t)?.name)
  const channels = [
    ...definition.exceptionIds.map((cid) => ({ id: cid, kind: 'exception', name: workspace.exceptions.find((e) => e.id === cid)?.name ?? '' })),
    ...definition.logIds.map((cid) => ({ id: cid, kind: 'log', name: workspace.logChannels.find((l) => l.id === cid)?.name ?? '' })),
  ]
  return (
    <div className="component-node">
      {definition.inputs.length > 0 && (
        <ul className="component-ports input-ports" aria-label="Inputs">
          {definition.inputs.map((p) => (
            <li key={p.id}>
              <Handle id={p.id} type="target" position={Position.Left} isConnectable={false} />
              <span className="port-name">{p.name + portMarks(p)}</span>
              {typeOf(p) && <span className="placement-type">{typeOf(p)}</span>}
            </li>
          ))}
        </ul>
      )}
      <div className="component-body">
        {hasContents(definition.diagram) && (
          <button className="open-button nodrag nopan" aria-label="Open component" title="Open" onClick={() => navigator.open(id)} />
        )}
        {resource.name}
      </div>
      {definition.outputs.length > 0 && (
        <ul className="component-ports output-ports" aria-label="Outputs">
          {definition.outputs.map((p) => (
            <li key={p.id}>
              <Handle id={p.id} type="source" position={Position.Right} isConnectable={false} />
              <span className="port-name">{p.name + portMarks(p)}</span>
              {typeOf(p) && <span className="placement-type">{typeOf(p)}</span>}
            </li>
          ))}
        </ul>
      )}
      {channels.length > 0 && (
        <ul className="component-ports channel-ports" aria-label="Exceptions and log channels">
          {channels.map((c) => (
            <li key={c.id} className={`port-${c.kind}`}>
              <Handle id={c.id} type="source" position={Position.Right} isConnectable={false} />
              {c.name}
            </li>
          ))}
        </ul>
      )}
      {resource.note && <NoteIcon />}
      {/* Always rendered, so a link can skip the ports. */}
      <SideHandles />
    </div>
  )
}
