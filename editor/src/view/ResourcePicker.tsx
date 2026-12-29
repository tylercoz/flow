import { useState } from 'react'
import { DomainError } from '../domain/DomainError'
import type { Diagram } from '../domain/Diagram'
import type { Position } from '../domain/NodeBounds'
import { RESOURCE_KINDS, type ResourceKind } from '../domain/ResourceKinds'
import { KIND_LABELS, SHAPE_LABELS } from './kindLabels'
import { useApp } from './AppProvider'
import { displayName } from './displayName'
import { ResourceIcon } from './resourceIcons'
import { TypePicker } from './TypePicker'
import { useEscapeKey } from './useEscapeKey'
import { useStore } from './useStore'
import { modalRef } from './modalFocus'

export { KIND_LABELS, SHAPE_LABELS }
type Props = { kind: ResourceKind; diagram: Diagram; position: Position; onClose: () => void; onPlaced: () => void }

export function ResourcePicker({ kind, diagram, position, onClose, onPlaced }: Props) {
  const { workspace, notifier, history } = useApp()
  useStore(workspace)
  useEscapeKey(onClose)
  const [name, setName] = useState('')
  const [typeId, setTypeId] = useState('')
  const typed = RESOURCE_KINDS[kind].typed
  const label = KIND_LABELS[kind]

  // Domain errors (e.g. a Resource deleted while the dialog is open) are shown, not swallowed.
  const run = (action: () => void) => {
    // One group, so the new Placement and the Frame membership it gains are one undo step.
    history.beginGroup()
    try {
      action()
      onPlaced()
      onClose()
    } catch (e) {
      if (!(e instanceof DomainError)) throw e
      notifier.post('resource-picker', e.message, 'transient')
    } finally {
      history.endGroup()
    }
  }

  return (
    <div className="dialog-backdrop">
      <div className="dialog" ref={modalRef} role="dialog" aria-modal="true" aria-label={`${label} picker`}>
        <div className="dialog-fields">
          {/* A component that would contain this Diagram is hidden: placing it would close a reference cycle. */}
          {workspace.resources
            .byKind(kind)
            .filter((resource) => !workspace.wouldCreateCycle(diagram, resource.id))
            .map((resource) => (
            <button type="button" className="picker-item" key={resource.id} onClick={() => run(() => diagram.addPlacement(resource.id, position))}>
              <ResourceIcon kind={kind} /> {displayName(resource, workspace.types, 'Unnamed')}
            </button>
          ))}
        </div>
        <form
          className="dialog-fields"
          onSubmit={(e) => {
            e.preventDefault()
            run(() => workspace.createPlacedResource(diagram, { kind, name, typeId: typed ? typeId : undefined }, position))
          }}
        >
          <div className="field-row">
            {/* Focused on open so the user can name the new resource without clicking first. */}
            <textarea
              aria-label="New resource name"
              rows={name.split('\n').length}
              value={name}
              onChange={(e) => setName(e.target.value)}
              // Enter submits like a single-line field; Shift+Enter inserts a newline.
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  e.currentTarget.form?.requestSubmit()
                }
              }}
              autoFocus
            />
          </div>
          {typed && (
            <div className="field-row">
              <TypePicker mode="single" label="Data Type" value={{ typeIds: typeId ? [typeId] : [], nullable: false }} onChange={(t) => setTypeId(t.typeIds[0] ?? '')} />
            </div>
          )}
          <button type="submit" disabled={typed && typeId === ''}>
            Create {label.toLowerCase()}
          </button>
        </form>
        <button type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  )
}
