import { useState } from 'react'
import { formatType, type TypeExpression } from '../domain/TypeExpression'
import { useApp } from './AppProvider'
import { toggleType } from './typeToggle'
import { useStore } from './useStore'
interface TypePickerProps {
  value: TypeExpression
  onChange: (next: TypeExpression) => void
  /** 'single' is a select for Resources that keep one type; it has no nullable flag. */
  mode?: 'multi' | 'single'
  label: string
  disabled?: boolean
}
export function TypePicker({ value, onChange, mode = 'multi', label, disabled }: TypePickerProps) {
  const { workspace, views } = useApp()
  useStore(workspace)
  useStore(views)
  const [naming, setNaming] = useState(false)
  const locked = disabled || views.readOnly
  const nameOf = (id: string) => workspace.types.find((t) => t.id === id)?.name || 'Unnamed type'
  // The new type is selected straight away; in single mode it replaces the current one.
  const create = (name: string) => {
    setNaming(false)
    if (!name.trim()) return
    const { id } = workspace.addType(name.trim())
    onChange(mode === 'single' ? { typeIds: [id], nullable: false } : toggleType(value, id))
  }
  if (naming) return <NewTypeField label={label} onDone={create} onCancel={() => setNaming(false)} />
  if (mode === 'single') {
    return (
      <select
        aria-label={label}
        value={value.typeIds[0] ?? ''}
        disabled={locked}
        onChange={(e) => (e.target.value === NEW ? setNaming(true) : onChange({ typeIds: e.target.value ? [e.target.value] : [], nullable: false }))}
      >
        <option value="">No type</option>
        {workspace.types.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name || 'Unnamed type'}
          </option>
        ))}
        {!locked && <option value={NEW}>New type...</option>}
      </select>
    )
  }
  return (
    <details className="type-picker">
      <summary aria-label={label}>{formatType(value, nameOf) || 'No type'}</summary>
      <div role="group" aria-label={`${label} options`}>
        {workspace.types.map((t) => (
          <label key={t.id}>
            <input type="checkbox" aria-label={`${label}: ${t.name || 'Unnamed type'}`} checked={value.typeIds.includes(t.id)} disabled={locked} onChange={() => onChange(toggleType(value, t.id))} />
            {t.name || 'Unnamed type'}
          </label>
        ))}
        <label>
          <input type="checkbox" aria-label={`${label}: nullable`} checked={value.nullable} disabled={locked || value.typeIds.length === 0} onChange={(e) => onChange({ ...value, nullable: e.target.checked })} />
          Nullable
        </label>
        {!locked && (
          <button type="button" onClick={() => setNaming(true)}>
            New type...
          </button>
        )}
      </div>
    </details>
  )
}
const NEW = '__new__'
function NewTypeField({ label, onDone, onCancel }: { label: string; onDone: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState('')
  return (
    <input
      type="text"
      autoFocus
      aria-label={`${label}: new type name`}
      placeholder="New type name"
      value={name}
      onChange={(e) => setName(e.target.value)}
      onKeyDown={(e) => {
        // Escape is consumed here so it cancels the field without also closing the surrounding dialog.
        if (e.key === 'Escape') {
          e.stopPropagation()
          onCancel()
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          e.stopPropagation()
          onDone(name)
        }
      }}
      onBlur={onCancel}
    />
  )
}
