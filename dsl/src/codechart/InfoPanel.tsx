import type { FactList, FactNode } from '../facts/types'
import { infoRows } from './infoRows'

export function InfoPanel({ list, node, collapsed, focused, onCollapse, onFocus, onClose }: {
  list: FactList
  node: FactNode
  collapsed: boolean
  focused: boolean
  onCollapse: (id: string) => void
  onFocus: (id: string | null) => void
  onClose: () => void
}) {
  return (
    <aside className="cc-panel cc-info" aria-label="Node info">
      <header className="cc-panel-head">
        <strong>{node.name}</strong>
        <button type="button" onClick={onClose}>Close</button>
      </header>
      <div className="cc-actions">
        <button type="button" onClick={() => onCollapse(node.id)}>{collapsed ? 'Expand' : 'Collapse'}</button>
        <button type="button" onClick={() => onFocus(focused ? null : node.id)}>{focused ? 'Clear neighbours' : 'Show neighbours'}</button>
      </div>
      <dl>
        {infoRows(list, node).map((r) => (
          <div key={r.label} className="cc-row">
            <dt>{r.label}</dt>
            <dd>{r.lines.map((l, i) => <div key={i} className={l === 'none' ? 'cc-none' : undefined}>{l}</div>)}</dd>
          </div>
        ))}
      </dl>
    </aside>
  )
}
