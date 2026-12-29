import type { DeleteFlow } from './DeleteFlow'
import { useEscapeKey } from './useEscapeKey'
import { useStore } from './useStore'
import { modalRef } from './modalFocus'

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

export function ConfirmDialog({ deleteFlow }: { deleteFlow: DeleteFlow }) {
  const { pending } = useStore(deleteFlow)
  useEscapeKey(() => deleteFlow.cancel())
  if (!pending) return null
  const { counts, scope } = pending
  return (
    <div className="dialog-backdrop">
      <div className="dialog" ref={modalRef} role="alertdialog" aria-modal="true" aria-labelledby="confirm-delete-title">
        <p id="confirm-delete-title">
          {scope === 'selection'
            ? `This deletes ${plural(counts.placements, 'node')} and ${plural(counts.links, 'link')}.`
            : `Deleting this resource also deletes ${plural(counts.placements, 'placement')} in all diagrams and ${plural(counts.links, 'attached link')}.`}
          {counts.contents &&
            ` ${scope === 'selection' ? 'Component contents' : 'Its diagram'} hold${scope === 'selection' ? '' : 's'} ${plural(counts.contents.nodes, 'node')} and ${plural(counts.contents.links, 'link')}, which are deleted too.`}
          {' Continue?'}
        </p>
        <button type="button" onClick={() => deleteFlow.cancel()}>
          Cancel
        </button>
        <button type="button" className="btn-danger" onClick={() => deleteFlow.confirm()}>
          Delete
        </button>
      </div>
    </div>
  )
}
