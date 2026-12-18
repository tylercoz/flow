import type { Diagram } from '../domain/Diagram'
import type { Placement } from '../domain/Placement'
import type { DeleteFlow } from './DeleteFlow'
import { Shape } from '../domain/Shape'
import { useApp } from './AppProvider'
import { useStore } from './useStore'
import { ComponentDefinitionDialog } from './ComponentDefinitionDialog'
import { ConfigEntriesDialog } from './ConfigEntriesDialog'
import { Inspector } from './Inspector'
import { MembersDialog } from './MembersDialog'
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
  const { views, launcher } = useApp()
  useStore(views)
  useStore(launcher)
  const open = launcher.current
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
      {open && (
        // Rendered here once so the breadcrumb and Inspector share one dialog; the disabled fieldset keeps it read-only.
        <fieldset className="readonly-fieldset" disabled={views.readOnly}>
          {open.kind === 'definition' ? (
            <ComponentDefinitionDialog resourceId={open.resourceId} onClose={() => launcher.close()} />
          ) : open.kind === 'members' ? (
            <MembersDialog resourceId={open.resourceId} onClose={() => launcher.close()} />
          ) : (
            <ConfigEntriesDialog resourceId={open.resourceId} onClose={() => launcher.close()} />
          )}
        </fieldset>
      )}
    </aside>
  )
}
