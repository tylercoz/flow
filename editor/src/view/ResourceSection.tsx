import type { Diagram } from '../domain/Diagram'
import type { Placement } from '../domain/Placement'
import { RESOURCE_KINDS } from '../domain/ResourceKinds'
import { RemoteField } from './RemoteField'
import { useApp } from './AppProvider'
import { AnnotationList } from './AnnotationList'
import type { DeleteFlow } from './DeleteFlow'
import { FocusGroup } from './FocusGroup'
import { TypePicker } from './TypePicker'

interface Props {
  item: Placement
  diagram: Diagram
  deleteFlow: DeleteFlow
}
export function ResourceSection({ item, diagram, deleteFlow }: Props) {
  const { workspace, launcher } = useApp()
  const resource = workspace.resources.get(item.resourceId)
  // A removed Resource drops its Placements in the same step, so this only guards a stale render.
  if (!resource) return null
  const idPrefix = `inspector-${item.id}`
  const count = workspace.placementCount(resource.id)
  return (
    <section className="inspector-section" aria-labelledby={`${idPrefix}-resource`}>
      <h3 id={`${idPrefix}-resource`}>Shared resource</h3>
      <p>{count === 1 ? '1 placement' : `${count} placements`}</p>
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
              <button type="button" onClick={() => launcher.openEntries(resource.id)}>
                Edit
              </button>
            </div>
          </div>
        )}
        {resource.path !== null && (
          <div>
            <label htmlFor={`${idPrefix}-path`}>Path</label>
            <input id={`${idPrefix}-path`} type="text" placeholder="helix/" value={resource.path} onChange={(e) => resource.setPath(e.target.value)} />
          </div>
        )}
        {resource.members && (
          <div>
            <label>Members</label>
            <div className="field-row entries-summary">
              <span>{resource.members.length}</span>
              <button type="button" onClick={() => launcher.openMembers(resource.id)}>
                Edit
              </button>
            </div>
          </div>
        )}
        {resource.showPreview !== null && (
          <div>
            <label htmlFor={`${idPrefix}-preview`}>
              <input id={`${idPrefix}-preview`} type="checkbox" checked={resource.showPreview} onChange={(e) => resource.setShowPreview(e.target.checked)} /> Show preview
            </label>
          </div>
        )}
        {RESOURCE_KINDS[resource.kind].typed && (
          <div>
            <label>Data Type</label>
            <TypePicker
              mode="single"
              label="Data Type"
              value={{ typeIds: resource.typeId ? [resource.typeId] : [], nullable: false }}
              onChange={(t) => t.typeIds[0] && workspace.setResourceType(resource.id, t.typeIds[0])}
            />
          </div>
        )}
        {resource.definition && (
          <div>
            <label>Definition</label>
            <div className="field-row entries-summary">
              <button type="button" onClick={() => launcher.openDefinition(resource.id)}>
                Edit
              </button>
            </div>
          </div>
        )}
        <div>
          <label htmlFor={`${idPrefix}-note`}>Note</label>
          <textarea id={`${idPrefix}-note`} rows={3} value={resource.note} onChange={(e) => resource.setNote(e.target.value)} />
        </div>
        {resource.example !== null && (
          <div>
            <label htmlFor={`${idPrefix}-example`}>Example</label>
            <textarea id={`${idPrefix}-example`} className="mono-textarea" rows={5} spellCheck={false} value={resource.example} onChange={(e) => resource.setExample(e.target.value)} />
          </div>
        )}
      </FocusGroup>
      <h4>Annotations</h4>
      <AnnotationList targetId={resource.id} targetKind="resource" defaultKind={resource.definition ? 'assumption' : 'todo'} idPrefix={idPrefix} />
      <button type="button" className="btn-danger btn-quiet" onClick={() => deleteFlow.request(diagram, { kind: 'resource', id: resource.id })}>
        Delete resource
      </button>
    </section>
  )
}
