import { DomainError } from '../domain/DomainError'
import { MEMBER_KINDS } from '../domain/ResourceKinds'
import { ResourceMembers } from '../domain/ResourceMembers'
import { useApp } from './AppProvider'
import { displayName } from './displayName'
import { IdListEditor } from './IdListEditor'
import { useEscapeKey } from './useEscapeKey'
import { useStore } from './useStore'
import { modalRef } from './modalFocus'

export function MembersDialog({ resourceId, onClose }: { resourceId: string; onClose: () => void }) {
  const { workspace, notifier } = useApp()
  useStore(workspace)
  useEscapeKey(onClose)
  const resource = workspace.resources.get(resourceId)
  // A removed Resource (e.g. via undo) leaves nothing to edit.
  if (!resource?.members) return null
  const allowed = MEMBER_KINDS[resource.kind] ?? []
  const lookup = (id: string) => workspace.resources.get(id)
  const wouldCycle = (id: string) => {
    try {
      ResourceMembers.check(resource.id, resource.kind, [id], lookup)
      return false
    } catch (e) {
      if (e instanceof DomainError && e.code === 'MEMBER_CYCLE') return true
      throw e
    }
  }
  // Current members stay listed so the editor can name them; the add select hides them.
  const entries = workspace.resources.all
    .filter((r) => r.id !== resource.id && allowed.includes(r.kind) && (resource.members?.includes(r.id) || !wouldCycle(r.id)))
    .map((r) => ({ id: r.id, name: displayName(r, workspace.types) }))
  const set = (ids: string[]) => {
    try {
      workspace.setMembers(resourceId, ids)
    } catch (e) {
      if (!(e instanceof DomainError)) throw e
      notifier.post('members', e.message, 'transient')
    }
  }
  return (
    <div className="dialog-backdrop">
      <div className="dialog dialog-wide" ref={modalRef} role="dialog" aria-modal="true" aria-label={`Members of ${resource.name || resource.kind}`}>
        <div className="dialog-fields">
          <IdListEditor label="Members" noun="member" entries={entries} chosen={resource.members} idPrefix="members" onChange={set} />
        </div>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}
