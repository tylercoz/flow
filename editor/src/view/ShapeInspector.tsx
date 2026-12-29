import type { Diagram } from '../domain/Diagram'
import type { Shape } from '../domain/Shape'
import { useApp } from './AppProvider'
import type { DeleteFlow } from './DeleteFlow'
import { FocusGroup } from './FocusGroup'
import { SHAPE_LABELS } from './ResourcePicker'
import { useStore } from './useStore'
export function ShapeInspector({ item, diagram, deleteFlow }: { item: Shape; diagram: Diagram; deleteFlow: DeleteFlow }) {
  // Re-render on every model change so the name always shows the live value.
  useStore(useApp().workspace)
  const id = `inspector-${item.id}-name`
  return (
    <>
      <FocusGroup className="inspector-fields">
        <div>
          <label htmlFor={id}>{SHAPE_LABELS[item.kind]} name</label>
          <textarea id={id} rows={item.name.split('\n').length} value={item.name} onChange={(e) => item.setName(e.target.value)} />
        </div>
      </FocusGroup>
      <button type="button" className="btn-danger" onClick={() => deleteFlow.request(diagram, { kind: 'shape', id: item.id })}>
        Delete
      </button>
    </>
  )
}
