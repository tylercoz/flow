import { useState, type ReactNode } from 'react'
import { useApp } from './AppProvider'
import { FocusGroup } from './FocusGroup'
import { useStore } from './useStore'
import { useEscapeKey } from './useEscapeKey'
import { sortEntries } from './sortEntries'
import { modalRef } from './modalFocus'

interface CatalogDialogProps {
  title: string
  /** Singular, lower-case: "environment variable". Builds the aria-labels and button text. */
  noun: string
  entries: readonly { id: string; name: string }[]
  /** How many Components use an entry. Omit when removal needs no confirmation. */
  usage?: (id: string) => number
  /** Extra editors shown at the end of an entry's row; `n` is the row number for aria-labels. */
  renderExtra?: (id: string, n: number, locked: boolean) => ReactNode
  onAdd: () => void
  onRename: (id: string, name: string) => void
  onRemove: (id: string) => void
  onClose: () => void
}

export function CatalogDialog({ title, noun, entries, usage, renderExtra, onAdd, onRename, onRemove, onClose }: CatalogDialogProps) {
  const { views } = useApp()
  useStore(views)
  // In View Mode the catalog can be read but not changed.
  const locked = views.readOnly
  // The entry awaiting confirmation, with how many Components lose it.
  const [pending, setPending] = useState<{ id: string; uses: number } | null>(null)
  // Escape backs out of the nested confirmation first, then closes the dialog.
  useEscapeKey(() => (pending ? setPending(null) : onClose()))
  // The order is fixed when the dialog opens so rows don't jump while typing a name.
  const [openOrder] = useState(() => sortEntries(entries).map((e) => e.id))
  const byId = new Map(entries.map((e) => [e.id, e]))
  const known = new Set(openOrder)
  const ordered = [
    ...openOrder.flatMap((id) => byId.get(id) ?? []),
    // Entries added since opening go last, in insertion order.
    ...entries.filter((e) => !known.has(e.id)),
  ]
  const label = noun[0].toUpperCase() + noun.slice(1)
  const titleId = `confirm-${noun.replace(' ', '-')}-title`
  // Removing an unused entry loses nothing, so only used ones need a confirmation.
  const remove = (id: string) => {
    const uses = usage?.(id) ?? 0
    if (uses === 0) onRemove(id)
    else setPending({ id, uses })
  }
  const confirm = () => {
    if (pending) onRemove(pending.id)
    setPending(null)
  }
  return (
    <div className="dialog-backdrop">
      <div className="dialog" ref={modalRef} role="dialog" aria-modal="true" aria-label={title}>
        <FocusGroup className="dialog-fields">
          {ordered.map((entry, i) => (
            <div className="field-row" key={entry.id}>
              <input type="text" aria-label={`${label} ${i + 1} name`} value={entry.name} readOnly={locked} onChange={(e) => onRename(entry.id, e.target.value)} />
              <button type="button" aria-label={`Remove ${noun} ${i + 1}`} disabled={locked} onClick={() => remove(entry.id)}>
                ×
              </button>
              {renderExtra?.(entry.id, i + 1, locked)}
            </div>
          ))}
        </FocusGroup>
        {pending && (
          <div role="alertdialog" aria-labelledby={titleId}>
            <p id={titleId}>
              Used by {pending.uses} component{pending.uses === 1 ? '' : 's'}. Remove it from {pending.uses === 1 ? 'it' : 'them'} and delete?
            </p>
            <button type="button" onClick={() => setPending(null)}>
              Cancel
            </button>
            <button type="button" className="btn-danger" onClick={confirm}>
              Delete
            </button>
          </div>
        )}
        {!locked && (
          <button type="button" onClick={onAdd}>
            Add {noun}
          </button>
        )}
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}
