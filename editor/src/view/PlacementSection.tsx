import type { Diagram } from '../domain/Diagram'
import type { Placement } from '../domain/Placement'
import { AnnotationList } from './AnnotationList'
import type { DeleteFlow } from './DeleteFlow'

interface Props {
  item: Placement
  diagram: Diagram
  deleteFlow: DeleteFlow
}
// Actions that affect only this spot on the canvas. Find lives in the canvas toolbar, not here.
export function PlacementSection({ item, diagram, deleteFlow }: Props) {
  return (
    <section className="inspector-section" aria-labelledby={`inspector-${item.id}-placement`}>
      <h3 id={`inspector-${item.id}-placement`}>This placement</h3>
      <button type="button" className="btn-danger btn-quiet" onClick={() => deleteFlow.request(diagram, { kind: 'placement', id: item.id })}>
        Delete placement
      </button>
      <h4>Annotations</h4>
      <AnnotationList targetId={item.id} targetKind="placement" defaultKind="todo" idPrefix={`inspector-${item.id}-placement`} />
    </section>
  )
}
