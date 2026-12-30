import { Handle, Position, type NodeProps } from '@xyflow/react'
import type { FactNode } from '../facts/types'
import { visibilityClass } from './chartLevel'

export interface ChartNodeData extends Record<string, unknown> {
  fact: FactNode
  kindLabel: string
  openable: boolean
  onOpen: (id: string) => void
}

// Handles exist only so React Flow draws the edges; the edge component uses the layout's own points.
export function ChartNode({ data, selected }: NodeProps) {
  const { fact, kindLabel, openable, onOpen } = data as ChartNodeData
  const external = fact.parent === null
  const vis = visibilityClass(fact.visibility)
  const classes = ['cc-node', `cc-kind-${fact.kind}`, `cc-${vis}`, fact.isTest && 'cc-test', external && 'cc-external', selected && 'cc-selected'].filter(Boolean).join(' ')
  return (
    <div className={classes} data-node={fact.id}>
      <Handle type="target" position={Position.Left} className="cc-handle" isConnectable={false} />
      <div className="cc-kindline">
        <span className="cc-icon" aria-hidden="true">{kindLabel.slice(0, 2)}</span>
        <span className="cc-kindlabel">{kindLabel}</span>
        {vis === 'scoped' && <span className="cc-scope">{fact.visibility}</span>}
      </div>
      <div className="cc-name">{fact.name}</div>
      {openable && (
        <button type="button" className="cc-open nodrag" onClick={(e) => { e.stopPropagation(); onOpen(fact.id) }}>
          Open
        </button>
      )}
      <Handle type="source" position={Position.Right} className="cc-handle" isConnectable={false} />
    </div>
  )
}
