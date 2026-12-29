import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from 'react'
import { NodeResizer, Handle, Position, useUpdateNodeInternals, type NodeProps, type ResizeParams } from '@xyflow/react'
import type { Size } from '../domain/NodeBounds'
import type { Resource } from '../domain/Resource'
import { SIDE_PORTS } from '../domain/ResourceKinds'
import { useApp } from './AppProvider'
import { CONFIG_PREVIEW_LIMIT, previewSummary } from './configPreview'
import { memberPreview } from './memberPreview'
import { displayName } from './displayName'
import { NODE_SIZE } from './nodeSize'
import { ChannelList } from './ChannelList'
import { PortList } from './PortList'
import { RenameInput, useRenameController } from './RenameInput'
import { NoteIcon, ResourceIcon } from './resourceIcons'
import { useMinContentSize } from './useMinContentSize'
import { useStore } from './useStore'

// Pointer travel above this between press and release means the user dragged the node.
const DRAG_THRESHOLD_PX = 4

// Smaller than a component's box: a non-component Resource has no port lists to fit.
const MIN_SIZE = { width: 120, height: 48 }

export const SIDE_POSITIONS: Record<(typeof SIDE_PORTS)[number], Position> = {
  top: Position.Top,
  right: Position.Right,
  bottom: Position.Bottom,
  left: Position.Left,
}

export function PlacementNode({ id, selected }: NodeProps) {
  const { navigator, workspace, views } = useApp()
  useStore(workspace)
  useStore(views)
  const diagram = navigator.current
  const placement = diagram.placement(id)
  const resource = diagram.resourceOf(id)
  const isComponent = !!resource?.definition
  const base = isComponent ? NODE_SIZE : MIN_SIZE

  // React Flow's width and height props are the measured size, which already includes the floor below, so the box
  // could never shrink after content is removed. Only NodeResizer's live size overrides the stored one.
  const [resizing, setResizing] = useState<Size | null>(null)
  const size = resizing ?? placement?.size
  // The stored size is a floor the box can grow past when ports are added.
  const floor = {
    minWidth: Math.max(base.width, size?.width ?? 0),
    minHeight: Math.max(base.height, size?.height ?? 0),
  }

  // The smallest box that still fits the content. Measured when a resize starts, because content changes
  // between resizes and a fixed minimum lets the user shrink the box past it.
  const { ref: box, minSize, measure: onResizeStart } = useMinContentSize(base)
  const onResize = (_: unknown, { width, height }: ResizeParams) => setResizing({ width, height })
  const onResizeEnd = (_: unknown, { x, y, width, height }: ResizeParams) => {
    setResizing(null)
    navigator.current.placement(id)?.setBounds({ x, y }, { width, height })
  }

  return (
    <>
      {/* Outside the clickable body so a resize drag is never mistaken for a click that starts a Rename. */}
      <NodeResizer
        isVisible={selected && !views.readOnly}
        minWidth={minSize.width}
        minHeight={minSize.height}
        onResizeStart={onResizeStart}
        onResize={onResize}
        onResizeEnd={onResizeEnd}
      />
      {resource?.definition ? (
        <ComponentBody id={id} selected={!!selected} resource={resource} box={box} style={floor} />
      ) : (
        resource && <ResourceBody id={id} resource={resource} box={box} style={floor} />
      )}
    </>
  )
}

type BodyStyle = { minWidth: number; minHeight: number }

interface ResourceBodyProps {
  id: string
  resource: Resource
  box: RefObject<HTMLDivElement | null>
  style: BodyStyle
}

function ResourceBody({ id, resource, box, style }: ResourceBodyProps) {
  const { workspace } = useApp()
  const controller = useRenameController()
  useStore(controller)
  const isText = resource.kind === 'text'
  const typeName = resource.typeId ? workspace.types.find((t) => t.id === resource.typeId)?.name : undefined
  const summary = resource.entries ? previewSummary(resource.entries, !!resource.showPreview) : undefined
  // Only members that still exist are shown.
  const members = resource.members
    ? memberPreview(resource.members.flatMap((m) => { const r = workspace.resources.get(m); return r ? [displayName(r, workspace.types, 'Unnamed')] : [] }))
    : undefined
  return (
    <div ref={box} style={style} className={isText ? 'placement-node text-node' : 'placement-node'} onDoubleClick={() => controller.start(id)}>
      {!isText && <ResourceIcon kind={resource.kind} />}
      <div className="placement-text">
        {controller.editingId === id ? (
          <RenameInput target={resource} controller={controller} />
        ) : (
          <span className="placement-name">{displayName(resource, workspace.types)}</span>
        )}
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
      {(isText ? [] : SIDE_PORTS).map((side) => (
        <span key={side}>
          {/* Same id and side for both roles; loose connection mode lets either start or end a Link.
              The two Handles overlap and the later one in the DOM receives the press, so the source goes last:
              a drag starts from the source and the Link points at the node it ends on. */}
          <Handle id={side} type="target" position={SIDE_POSITIONS[side]} />
          <Handle id={side} type="source" position={SIDE_POSITIONS[side]} />
        </span>
      ))}
    </div>
  )
}

interface ComponentBodyProps {
  id: string
  selected: boolean
  resource: Resource
  box: RefObject<HTMLDivElement | null>
  style: BodyStyle
}

function ComponentBody({ id, selected, resource, box, style }: ComponentBodyProps) {
  const { navigator, workspace, views } = useApp()
  const controller = useRenameController()
  useStore(controller)
  // With Ports off the ports are hidden; every Link then ends on a side Handle instead.
  const sideHandles = !views.isOn('ports')
  const inputs = resource.definition?.inputs ?? []
  const outputs = resource.definition?.outputs ?? []
  const updateNodeInternals = useUpdateNodeInternals()
  const channelIds = [...(resource.definition?.exceptionIds ?? []), ...(resource.definition?.logIds ?? [])]
  const portKey = sideHandles ? 'sides' : [...inputs, ...outputs].map((p) => p.id).concat(channelIds).join()
  // React Flow measures Handles only when told; without this a new or removed port keeps stale connection points.
  useEffect(() => updateNodeInternals(id), [id, portKey, updateNodeInternals])

  // React Flow selects a node on click. Capturing `selected` at pointerdown is still correct because
  // pointerdown precedes click, so the previous Focus is still visible.
  const press = useRef({ wasFocused: false, x: 0, y: 0 })
  const onPointerDown = (e: PointerEvent) => {
    press.current = { wasFocused: selected, x: e.clientX, y: e.clientY }
  }
  const onClick = (e: MouseEvent) => {
    const { wasFocused, x, y } = press.current
    const dragged = Math.hypot(e.clientX - x, e.clientY - y) > DRAG_THRESHOLD_PX
    // detail > 1 belongs to a double-click.
    if (e.detail === 1 && wasFocused && !dragged) controller.schedule(id)
  }

  return (
    <div ref={box} style={style} className="component-node">
      {!sideHandles && <PortList ports={inputs} field="inputs" onChange={(next) => workspace.setPorts(resource.id, 'inputs', next)} />}
      {/* Only the name box starts a Rename, so clicking a port name does not. */}
      <div
        className="component-body"
        onPointerDown={onPointerDown}
        onClick={onClick}
        onDoubleClick={() => controller.start(id)}
      >
        {/* Stops the press and click so opening is not mistaken for a drag or a Rename start. */}
        <button
          className="open-button nodrag nopan"
          aria-label="Open component"
          title="Open"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            navigator.open(id)
          }}
          onDoubleClick={(e) => e.stopPropagation()}
        />
        {controller.editingId === id ? <RenameInput target={resource} controller={controller} /> : resource.name}
      </div>
      {!sideHandles && <PortList ports={outputs} field="outputs" onChange={(next) => workspace.setPorts(resource.id, 'outputs', next)} />}
      {!sideHandles && resource.definition && <ChannelList definition={resource.definition} workspace={workspace} />}
      {resource.note && <NoteIcon />}
      {/* Always rendered, so a Link can skip the ports; the shared CSS shows handles only on hover, selection or while connecting. */}
      {SIDE_PORTS.map((side) => (
        <span key={side}>
          {/* Same overlap and ordering as ResourceBody. */}
          <Handle id={side} type="target" position={SIDE_POSITIONS[side]} />
          <Handle id={side} type="source" position={SIDE_POSITIONS[side]} />
        </span>
      ))}
    </div>
  )
}
