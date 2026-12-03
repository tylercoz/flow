import { useState } from 'react'
import type { Diagram } from '../domain/Diagram'
import type { Placement } from '../domain/Placement'
import { RESOURCE_KINDS } from '../domain/ResourceKinds'
import { ComponentDefinitionDialog } from './ComponentDefinitionDialog'
import { ConfigEntriesDialog } from './ConfigEntriesDialog'
import { RemoteField } from './RemoteField'
import { useApp } from './AppProvider'
import type { DeleteFlow } from './DeleteFlow'
import { DropdownMenu } from './DropdownMenu'
import { FocusGroup } from './FocusGroup'
import { useStore } from './useStore'
interface InspectorProps {
  /** The selected Placement. Sidebar renders a placeholder instead when nothing is selected. */
  item: Placement
  /** The Diagram that contains `item`; DeleteFlow removes it from here. */
  diagram: Diagram
  deleteFlow: DeleteFlow
}
export function Inspector({ item, diagram, deleteFlow }: InspectorProps) {
  // Re-render on every model change so the inputs always show the live values.
  const { workspace } = useApp()
  useStore(workspace)
  const [editingEntries, setEditingEntries] = useState(false)
  const [editingDefinition, setEditingDefinition] = useState(false)
  const resource = workspace.resources.get(item.resourceId)
  // A removed Resource drops its Placements in the same step, so this only guards a stale render.
  if (!resource) return null
  const idPrefix = `inspector-${item.id}`
  return (
    <>
      <FocusGroup className="inspector-fields">
        <div>
          <label htmlFor={`${idPrefix}-name`}>Name</label>
          <textarea id={`${idPrefix}-name`} rows={resource.name.split('\n').length} value={resource.name} onChange={(e) => resource.setName(e.target.value)} />
        </div>
        {resource.remote !== null && (
          <div>
            <label htmlFor={`${idPrefix}-remote`}>Remote</label>
            <RemoteField resource={resource} id={`${idPrefix}-remote`} />
          </div>
        )}
        {resource.format !== null && (
          <div>
            <label htmlFor={`${idPrefix}-format`}>Format</label>
            <input id={`${idPrefix}-format`} type="text" value={resource.format} onChange={(e) => resource.setFormat(e.target.value)} />
          </div>
        )}
        {resource.entries && (
          <div>
            <label>Entries</label>
            <div className="field-row entries-summary">
              <span>{resource.entries.length}</span>
              <button type="button" onClick={() => setEditingEntries(true)}>
                Edit
              </button>
            </div>
            {editingEntries && <ConfigEntriesDialog resourceId={resource.id} onClose={() => setEditingEntries(false)} />}
          </div>
        )}
        {RESOURCE_KINDS[resource.kind].typed && (
          <div>
            <label htmlFor={`${idPrefix}-type`}>Data Type</label>
            <select
              id={`${idPrefix}-type`}
              value={resource.typeId ?? ''}
              onChange={(e) => workspace.setResourceType(resource.id, e.target.value)}
            >
              {workspace.types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name || 'Unnamed type'}
                </option>
              ))}
            </select>
          </div>
        )}
        {resource.definition && (
          <div>
            <label>Definition</label>
            <div className="field-row entries-summary">
              <button type="button" onClick={() => setEditingDefinition(true)}>
                Edit
              </button>
            </div>
            {editingDefinition && <ComponentDefinitionDialog resourceId={resource.id} onClose={() => setEditingDefinition(false)} />}
          </div>
        )}
      </FocusGroup>
      <DropdownMenu
        label="Delete"
        up
        buttonClassName="btn-danger btn-quiet"
        items={[
          { label: 'Delete placement', onSelect: () => deleteFlow.request(diagram, { kind: 'placement', id: item.id }) },
          { label: 'Delete resource', onSelect: () => deleteFlow.request(diagram, { kind: 'resource', id: resource.id }) },
        ]}
      />
    </>
  )
}
