import type { Diagram } from '../domain/Diagram'
import type { Placement } from '../domain/Placement'
import { useApp } from './AppProvider'
import type { DeleteFlow } from './DeleteFlow'
import { PlacementSection } from './PlacementSection'
import { ResourceSection } from './ResourceSection'
import { useStore } from './useStore'
interface InspectorProps {
  /** The selected Placement. Sidebar renders a placeholder instead when nothing is selected. */
  item: Placement
  /** The Diagram that contains `item`; DeleteFlow removes it from here. */
  diagram: Diagram
  deleteFlow: DeleteFlow
}
export function Inspector({ item, diagram, deleteFlow }: InspectorProps) {
  // Re-render on every model change so the sections always show the live values.
  const { workspace } = useApp()
  useStore(workspace)
  return (
    <>
      <PlacementSection item={item} diagram={diagram} deleteFlow={deleteFlow} />
      <ResourceSection item={item} diagram={diagram} deleteFlow={deleteFlow} />
    </>
  )
}
