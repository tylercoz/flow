import type { ComponentDefinition } from '../domain/ComponentDefinition'
import type { ConfigEntry } from '../domain/ConfigEntry'
import type { NewPort, Port } from '../domain/Port'
import type { Diagram } from '../domain/Diagram'
import type { Placement } from '../domain/Placement'
import type { Resource } from '../domain/Resource'
import { RESOURCE_KINDS } from '../domain/ResourceKinds'
import { RemoteField } from './RemoteField'
import { useApp } from './AppProvider'
import type { DeleteFlow } from './DeleteFlow'
import { FocusGroup } from './FocusGroup'
import { IdListEditor } from './IdListEditor'
import { useStore } from './useStore'

interface InspectorProps {
  /** The selected Placement. Sidebar renders a placeholder instead when nothing is selected. */
  item: Placement
  /** The Diagram that contains `item`; DeleteFlow removes it from here. */
  diagram: Diagram
  deleteFlow: DeleteFlow
}

type ListField = 'inputs' | 'outputs'

export function Inspector({ item, diagram, deleteFlow }: InspectorProps) {
  // Re-render on every model change so the inputs always show the live values.
  const { workspace } = useApp()
  useStore(workspace)
  const resource = workspace.resources.get(item.resourceId)
  // A removed Resource drops its Placements in the same step, so this only guards a stale render.
  if (!resource) return null
  const definition = resource.definition
  const idPrefix = `inspector-${item.id}`

  // Edits replace the whole list; Workspace.setPorts also drops the Links of removed ports.
  const list = (res: Resource, def: ComponentDefinition, field: ListField, label: string, noun: string) => {
    const ports = def[field]
    const set = (next: NewPort[]) => workspace.setPorts(res.id, field, next)
    const update = (i: number, change: Partial<Port>) => set(ports.map((p, j) => (j === i ? { ...p, ...change } : p)))
    return (
      <div>
        <label>{label}</label>
        {ports.map((port, i) => (
          <div className="field-row" key={port.id}>
            <input type="text" aria-label={`${noun} ${i + 1} name`} value={port.name} onChange={(e) => update(i, { name: e.target.value })} />
            <select aria-label={`${noun} ${i + 1} type`} value={port.typeId ?? ''} onChange={(e) => update(i, { typeId: e.target.value || null })}>
              <option value="">No type</option>
              {workspace.types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name || 'Unnamed type'}
                </option>
              ))}
            </select>
            {field === 'inputs' && (
              <>
                <label>
                  <input type="checkbox" aria-label={`${noun} ${i + 1} accepts multiple`} checked={!!port.multiple} onChange={(e) => update(i, { multiple: e.target.checked || undefined })} />
                  …
                </label>
                <label>
                  <input type="checkbox" aria-label={`${noun} ${i + 1} optional`} checked={!!port.optional} onChange={(e) => update(i, { optional: e.target.checked || undefined })} />
                  ?
                </label>
              </>
            )}
            <button type="button" aria-label={`Remove ${noun} ${i + 1}`} onClick={() => set(ports.filter((_, j) => j !== i))}>
              ×
            </button>
          </div>
        ))}
        <button type="button" onClick={() => set([...ports, { name: '', typeId: null }])}>
          Add {noun}
        </button>
      </div>
    )
  }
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
            {resource.entries.map((entry, i) => {
              const entries = resource.entries ?? []
              const update = (change: Partial<ConfigEntry>) => workspace.setConfigEntries(resource.id, entries.map((x, j) => (j === i ? { ...x, ...change } : x)))
              return (
                <div className="config-entry" key={entry.id}>
                  <div className="field-row">
                    <input type="text" aria-label={`Entry ${i + 1} key`} placeholder="Key" value={entry.key} onChange={(e) => update({ key: e.target.value })} />
                    <input type="text" aria-label={`Entry ${i + 1} value`} placeholder="Value" value={entry.value} onChange={(e) => update({ value: e.target.value })} />
                    <select aria-label={`Entry ${i + 1} type`} value={entry.typeId ?? ''} onChange={(e) => update({ typeId: e.target.value || null })}>
                      <option value="">No type</option>
                      {workspace.types.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name || 'Unnamed type'}
                        </option>
                      ))}
                    </select>
                    <button type="button" aria-label={`Remove entry ${i + 1}`} onClick={() => workspace.setConfigEntries(resource.id, entries.filter((_, j) => j !== i))}>
                      ×
                    </button>
                  </div>
                  <input type="text" aria-label={`Entry ${i + 1} note`} placeholder="Note" value={entry.note} onChange={(e) => update({ note: e.target.value })} />
                </div>
              )
            })}
            <button type="button" onClick={() => workspace.setConfigEntries(resource.id, [...resource.entries!, { key: '', value: '', typeId: null, note: '' }])}>
              Add entry
            </button>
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
        {definition && (
          <>
            {list(resource, definition, 'inputs', 'Inputs', 'input')}
            {list(resource, definition, 'outputs', 'Outputs', 'output')}
            <IdListEditor
              label="Exceptions"
              noun="exception"
              entries={workspace.exceptions}
              chosen={definition.exceptionIds}
              idPrefix={idPrefix}
              onChange={(ids) => definition.setExceptions(ids)}
            />
            <IdListEditor
              label="Environment variables"
              noun="environment variable"
              entries={workspace.environmentVariables}
              chosen={definition.environmentVariableIds}
              idPrefix={idPrefix}
              onChange={(ids) => definition.setEnvironmentVariables(ids)}
            />
            <div>
              <label>Local variables</label>
              {definition.localVariables.map((variable, i) => (
                <div className="field-row" key={variable.id}>
                  <input
                    type="text"
                    aria-label={`Local variable ${i + 1} name`}
                    value={variable.name}
                    onChange={(e) => definition.setLocalVariables(definition.localVariables.map((v, j) => (j === i ? { ...v, name: e.target.value } : v)))}
                  />
                  <button
                    type="button"
                    aria-label={`Remove local variable ${i + 1}`}
                    onClick={() => definition.setLocalVariables(definition.localVariables.filter((_, j) => j !== i))}
                  >
                    ×
                  </button>
                </div>
              ))}
              <button type="button" onClick={() => definition.setLocalVariables([...definition.localVariables, { name: '' }])}>
                Add local variable
              </button>
            </div>
            <div>
              <label htmlFor={`${idPrefix}-notes`}>Notes</label>
              <textarea
                id={`${idPrefix}-notes`}
                rows={4}
                value={definition.notes}
                onChange={(e) => definition.setNotes(e.target.value)}
              />
            </div>
          </>
        )}
      </FocusGroup>
      <button type="button" className="btn-danger" onClick={() => deleteFlow.request(diagram, { kind: 'placement', id: item.id })}>
        Delete
      </button>
      <button type="button" className="btn-danger" onClick={() => deleteFlow.request(diagram, { kind: 'resource', id: resource.id })}>
        Delete resource
      </button>
    </>
  )
}
