import type { Diagram } from '../domain/Diagram'
import type { Placement } from '../domain/Placement'
import type { DeleteFlow } from './DeleteFlow'
import { Shape } from '../domain/Shape'
import { useApp } from './AppProvider'
import { useStore } from './useStore'
import { Inspector } from './Inspector'
import { ShapeInspector } from './ShapeInspector'
type Props = {
  /** The selected Placement or Shape, if any. */
  item: Placement | Shape | undefined
  diagram: Diagram
  deleteFlow: DeleteFlow
  /** Width in px; owned by App so it survives selection changes. */
  width: number
}
export function Sidebar({ item, diagram, deleteFlow, width }: Props) {
  const { views } = useApp()
  useStore(views)
  return (
    <aside className="inspector" style={{ width }} aria-label="Sidebar">
      <div className="sidebar-panel">
        {item instanceof Shape ? (
          // A disabled fieldset disables every control inside it, so the Inspector stays readable but cannot edit.
          <fieldset className="readonly-fieldset" disabled={views.readOnly}>
            <ShapeInspector key={item.id} item={item} diagram={diagram} deleteFlow={deleteFlow} />
          </fieldset>
        ) : item ? (
          <fieldset className="readonly-fieldset" disabled={views.readOnly}>
            <Inspector key={item.id} item={item} diagram={diagram} deleteFlow={deleteFlow} />
          </fieldset>
        ) : (
          <p className="inspector-empty">Select an item to see its details.</p>
        )}
      </div>
    </aside>
  )
}
