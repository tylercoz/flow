import { useState } from 'react'
import { availableEntries } from './idListEdit'
import { NewNameField } from './NewNameField'
interface IdListEditorProps {
  label: string
  /** Singular, lower-case: "exception". Builds the aria-labels, select id and placeholder. */
  noun: string
  entries: readonly { id: string; name: string }[]
  chosen: readonly string[]
  /** Prefix that keeps the add select's id unique per Inspector. */
  idPrefix: string
  onChange: (ids: string[]) => void
  /** Creates a catalog entry with this name and lists it. Omit when entries cannot be created here. */
  onCreate?: (name: string) => void
}
// The select's value for "New ...", which no catalog id can equal.
const NEW = '__new__'
export function IdListEditor({ label, noun, entries, chosen, idPrefix, onChange, onCreate }: IdListEditorProps) {
  const [naming, setNaming] = useState(false)
  const names = new Map(entries.map((e) => [e.id, e.name]))
  const available = availableEntries(entries, chosen)
  const addId = `${idPrefix}-add-${noun.replace(' ', '-')}`
  const create = (name: string) => {
    setNaming(false)
    if (name.trim()) onCreate?.(name.trim())
  }
  return (
    <div className="id-list">
      <label htmlFor={addId}>{label}</label>
      {chosen.map((id, i) => (
        <div className="field-row" key={id}>
          <span>{names.get(id) || `Unnamed ${noun}`}</span>
          <button type="button" aria-label={`Remove ${noun} ${i + 1}`} onClick={() => onChange(chosen.filter((c) => c !== id))}>
            ×
          </button>
        </div>
      ))}
      {naming ? (
        <NewNameField label={`New ${noun} name`} placeholder={`New ${noun} name`} onDone={create} onCancel={() => setNaming(false)} />
      ) : (
        // Controlled at '' so choosing an entry adds it and the select returns to its prompt.
        <select
          id={addId}
          value=""
          disabled={available.length === 0 && !onCreate}
          onChange={(e) => (e.target.value === NEW ? setNaming(true) : onChange([...chosen, e.target.value]))}
        >
          <option value="">Add {noun}</option>
          {available.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name || `Unnamed ${noun}`}
            </option>
          ))}
          {onCreate && <option value={NEW}>New {noun}...</option>}
        </select>
      )}
    </div>
  )
}
