import { SCHEMA_VERSION } from '../domain/WorkspaceSnapshot'
import { useApp } from './AppProvider'
import { FocusGroup } from './FocusGroup'
import { useEscapeKey } from './useEscapeKey'
import { useStore } from './useStore'
import { modalRef } from './modalFocus'

const formatTime = (iso: string) => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString()
}

export function ProjectDialog({ onClose }: { onClose: () => void }) {
  const { workspace } = useApp()
  useStore(workspace)
  useEscapeKey(onClose)
  const { name, description, createdAt, updatedAt } = workspace.project
  return (
    <div className="dialog-backdrop">
      <div className="dialog project-dialog" ref={modalRef} role="dialog" aria-modal="true" aria-label="Project">
        <FocusGroup className="dialog-fields">
          <label className="stacked-field">
            Name
            <input type="text" value={name} onChange={(e) => workspace.setProjectName(e.target.value)} />
          </label>
          <label className="stacked-field">
            Description
            <textarea rows={4} value={description} onChange={(e) => workspace.setProjectDescription(e.target.value)} />
          </label>
        </FocusGroup>
        <p className="dialog-meta">Created {formatTime(createdAt)}</p>
        <p className="dialog-meta">Last saved to a file {formatTime(updatedAt)}</p>
        <p className="dialog-meta">Schema version {SCHEMA_VERSION}</p>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}
