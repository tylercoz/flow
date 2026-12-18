import { useState } from 'react'
import type { NewPort, Port } from '../domain/Port'
import { useApp } from './AppProvider'
import { FocusGroup } from './FocusGroup'
import { IdListEditor } from './IdListEditor'
import { TypePicker } from './TypePicker'
import { useEscapeKey } from './useEscapeKey'
import { useStore } from './useStore'

const TABS = [
  { id: 'description', label: 'Description' },
  { id: 'inputs', label: 'Inputs' },
  { id: 'outputs', label: 'Outputs' },
  { id: 'exceptions', label: 'Exceptions' },
  { id: 'logs', label: 'Log channels' },
  { id: 'environment', label: 'Environment variables' },
  { id: 'configuration', label: 'Configuration' },
  { id: 'locals', label: 'Local variables' },
] as const
type TabId = (typeof TABS)[number]['id']

export function ComponentDefinitionDialog({ resourceId, onClose }: { resourceId: string; onClose: () => void }) {
  const { workspace } = useApp()
  useStore(workspace)
  useEscapeKey(onClose)
  const [tab, setTab] = useState<TabId>('description')
  const resource = workspace.resources.get(resourceId)
  const definition = resource?.definition
  // A removed Resource (e.g. via undo) leaves nothing to edit.
  if (!resource || !definition) return null
  const idPrefix = `definition-${resource.id}`

  // Edits replace the whole list; Workspace.setPorts also drops the Links of removed ports.
  const ports = (field: 'inputs' | 'outputs', noun: string) => {
    const current = definition[field]
    const set = (next: NewPort[]) => workspace.setPorts(resource.id, field, next)
    const update = (i: number, change: Partial<Port>) => set(current.map((p, j) => (j === i ? { ...p, ...change } : p)))
    return (
      <>
        {current.map((port, i) => (
          <div className="field-row" key={port.id}>
            <input type="text" aria-label={`${noun} ${i + 1} name`} value={port.name} onChange={(e) => update(i, { name: e.target.value })} />
            <TypePicker label={`${noun} ${i + 1} type`} value={{ typeIds: port.typeIds, nullable: !!port.nullable }} onChange={(t) => update(i, { typeIds: [...t.typeIds], nullable: t.nullable || undefined })} />
            <input type="text" aria-label={`${noun} ${i + 1} validation`} placeholder="Validation" value={port.validation ?? ''} onChange={(e) => update(i, { validation: e.target.value || undefined })} />
            {field === 'inputs' && (
              <>
                <label className="port-flag" title="Accepts multiple links">
                  <input type="checkbox" aria-label={`${noun} ${i + 1} accepts multiple`} checked={!!port.multiple} onChange={(e) => update(i, { multiple: e.target.checked || undefined })} />
                  Multiple
                </label>
                <label className="port-flag" title="Link is not required">
                  <input type="checkbox" aria-label={`${noun} ${i + 1} optional`} checked={!!port.optional} onChange={(e) => update(i, { optional: e.target.checked || undefined })} />
                  Optional
                </label>
              </>
            )}
            <button type="button" className="remove-row" aria-label={`Remove ${noun} ${i + 1}`} onClick={() => set(current.filter((_, j) => j !== i))}>
              ×
            </button>
          </div>
        ))}
        <button type="button" className="add-row" onClick={() => set([...current, { name: '', typeIds: [] }])}>
          Add {noun}
        </button>
      </>
    )
  }

  const panel = {
    inputs: () => ports('inputs', 'input'),
    outputs: () => ports('outputs', 'output'),
    exceptions: () => (
      <IdListEditor
        label="Exceptions"
        noun="exception"
        entries={workspace.exceptions}
        chosen={definition.exceptionIds}
        idPrefix={idPrefix}
        onChange={(ids) => definition.setExceptions(ids)}
      />
    ),
    logs: () => (
      <IdListEditor
        label="Log channels"
        noun="log channel"
        entries={workspace.logChannels}
        chosen={definition.logIds}
        idPrefix={idPrefix}
        onChange={(ids) => definition.setLogs(ids)}
      />
    ),
    environment: () => (
      <IdListEditor
        label="Environment variables"
        noun="environment variable"
        entries={workspace.environmentVariables}
        chosen={definition.environmentVariableIds}
        idPrefix={idPrefix}
        onChange={(ids) => definition.setEnvironmentVariables(ids)}
      />
    ),
    configuration: () => (
      <IdListEditor
        label="Configuration"
        noun="configuration"
        entries={workspace.resources.byKind('configuration')}
        chosen={definition.configurationIds}
        idPrefix={idPrefix}
        onChange={(ids) => definition.setConfigurations(ids)}
      />
    ),
    locals: () => (
      <>
        {definition.localVariables.map((variable, i) => (
          <div className="field-row" key={variable.id}>
            <input
              type="text"
              aria-label={`Local variable ${i + 1} name`}
              value={variable.name}
              onChange={(e) => definition.setLocalVariables(definition.localVariables.map((v, j) => (j === i ? { ...v, name: e.target.value } : v)))}
            />
            <TypePicker
              label={`Local variable ${i + 1} type`}
              value={{ typeIds: variable.typeIds ?? [], nullable: !!variable.nullable }}
              onChange={(t) => definition.setLocalVariables(definition.localVariables.map((v, j) => (j === i ? { ...v, typeIds: [...t.typeIds], nullable: t.nullable || undefined } : v)))}
            />
            <input
              type="text"
              aria-label={`Local variable ${i + 1} format`}
              placeholder="Format"
              value={variable.format ?? ''}
              onChange={(e) => definition.setLocalVariables(definition.localVariables.map((v, j) => (j === i ? { ...v, format: e.target.value || undefined } : v)))}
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
      </>
    ),
    description: () => (
      <textarea aria-label="Description" rows={8} value={definition.notes} onChange={(e) => definition.setNotes(e.target.value)} />
    ),
  }[tab]

  return (
    <div className="dialog-backdrop">
      <div className="dialog dialog-wide definition-dialog" role="dialog" aria-modal="true" aria-label={`Edit ${resource.name || 'component'}`}>
        <div className="tab-list dialog-tabs" role="tablist">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`${idPrefix}-tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`${idPrefix}-panel`}
              className="tab"
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <FocusGroup className="dialog-fields">
          <div role="tabpanel" id={`${idPrefix}-panel`} aria-labelledby={`${idPrefix}-tab-${tab}`} className="dialog-panel">
            {panel()}
          </div>
        </FocusGroup>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}
