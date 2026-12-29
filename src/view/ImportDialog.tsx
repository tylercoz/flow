import { useState } from 'react'
import { DomainError } from '../domain/DomainError'
import type { ImportSource } from '../persistence/ProjectImporter'
import { useApp } from './AppProvider'
import { FocusGroup } from './FocusGroup'
import { useEscapeKey } from './useEscapeKey'
import { modalRef } from './modalFocus'

export const IMPORT_NOTICE_KEY = 'import'

export function ImportDialog({ source, onClose }: { source: ImportSource; onClose: () => void }) {
  const { workspace, navigator, importer, notifier } = useApp()
  useEscapeKey(onClose)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const allSelected = selected.size === source.components.length
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })

  const submit = () => {
    try {
      // Keep source order rather than click order, so the imported row is predictable.
      const ids = source.components.map((c) => c.id).filter((id) => selected.has(id))
      importer.import(source, ids, workspace, navigator.current)
    } catch (e) {
      if (!(e instanceof DomainError)) throw e
      notifier.post(IMPORT_NOTICE_KEY, e.message, 'transient')
    }
    onClose()
  }

  return (
    <div className="dialog-backdrop">
      <div className="dialog project-dialog" ref={modalRef} role="dialog" aria-modal="true" aria-label="Import components">
        <p className="dialog-meta">Import from {source.projectName || 'Untitled project'}</p>
        {source.components.length === 0 ? (
          <p className="dialog-meta">This project has no components.</p>
        ) : (
          <>
            <button type="button" onClick={() => setSelected(allSelected ? new Set() : new Set(source.components.map((c) => c.id)))}>
              {allSelected ? 'Select none' : 'Select all'}
            </button>
            <FocusGroup className="dialog-fields">
              {source.components.map((c) => (
                <label key={c.id}>
                  <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} /> {c.name}
                </label>
              ))}
            </FocusGroup>
          </>
        )}
        <button type="button" disabled={selected.size === 0} onClick={submit}>
          Import
        </button>
        <button type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  )
}
