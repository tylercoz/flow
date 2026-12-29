import { useState } from 'react'
// An inline field for naming a catalog entry where it is picked, so the user does not leave the dialog to create one.
export function NewNameField({ label, placeholder, onDone, onCancel }: { label: string; placeholder: string; onDone: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState('')
  return (
    <input
      type="text"
      autoFocus
      aria-label={label}
      placeholder={placeholder}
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
