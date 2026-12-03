import type { NewConfigEntry } from '../domain/ConfigEntry'
import { useApp } from './AppProvider'
import { FocusGroup } from './FocusGroup'
import { useEscapeKey } from './useEscapeKey'
import { useStore } from './useStore'

export function ConfigEntriesDialog({ resourceId, onClose }: { resourceId: string; onClose: () => void }) {
  const { workspace } = useApp()
  useStore(workspace)
  useEscapeKey(onClose)
  const resource = workspace.resources.get(resourceId)
  // A removed Resource (e.g. via undo) leaves nothing to edit.
  if (!resource?.entries) return null
  const entries = resource.entries
  const set = (next: readonly NewConfigEntry[]) => workspace.setConfigEntries(resourceId, next)
  return (
    <div className="dialog-backdrop">
      <div className="dialog dialog-wide" role="dialog" aria-modal="true" aria-label={`Edit ${resource.name || 'configuration'}`}>
        <FocusGroup className="dialog-fields">
          {entries.map((entry, i) => {
            const update = (change: Partial<typeof entry>) => set(entries.map((x, j) => (j === i ? { ...x, ...change } : x)))
            return (
              <div className="field-row config-entry" key={entry.id}>
                <input type="text" aria-label={`Entry ${i + 1} key`} placeholder="Key" value={entry.key} onChange={(e) => update({ key: e.target.value })} />
                <textarea rows={1} aria-label={`Entry ${i + 1} note`} placeholder="Note" value={entry.note} onChange={(e) => update({ note: e.target.value })} />
                <button type="button" className="remove-row" aria-label={`Remove entry ${i + 1}`} onClick={() => set(entries.filter((_, j) => j !== i))}>
                  ×
                </button>
              </div>
            )
          })}
        </FocusGroup>
        <button type="button" onClick={() => set([...entries, { key: '', typeId: null, note: '' }])}>
          Add entry
        </button>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}
