import { useState } from 'react'
import type { StructField, TypeKind, TypeShape } from '../domain/DataType'
import { DomainError } from '../domain/DomainError'
import { useApp } from './AppProvider'
import { CatalogDialog } from './CatalogDialog'
import { useStore } from './useStore'
export function TypesDialog({ onClose }: { onClose: () => void }) {
  const { workspace, notifier } = useApp()
  useStore(workspace)
  // Domain errors (a struct containing itself, a removed type) are shown, not swallowed.
  const guard = (action: () => void) => {
    try {
      action()
    } catch (e) {
      if (!(e instanceof DomainError)) throw e
      notifier.post('types', e.message, 'transient')
    }
  }
  return (
    <CatalogDialog
      title="Types"
      noun="type"
      entries={workspace.types}
      renderExtra={(id, n, locked) => <TypeShapeEditor id={id} n={n} locked={locked} guard={guard} />}
      onAdd={() => workspace.addType('')}
      onRename={(id, name) => workspace.renameType(id, name)}
      onRemove={(id) => guard(() => workspace.removeType(id))}
      onClose={onClose}
    />
  )
}
interface EditorProps {
  id: string
  n: number
  locked: boolean
  guard: (action: () => void) => void
}
function TypeShapeEditor({ id, n, locked, guard }: EditorProps) {
  const { workspace } = useApp()
  const type = workspace.types.find((t) => t.id === id)
  const kind = type?.kind ?? 'primitive'
  const values = type?.values ?? []
  const fields = type?.fields ?? []
  // Typed lines are kept as a draft and committed on blur, so a blank line being typed is not stripped away.
  const [draft, setDraft] = useState<string | null>(null)
  if (!type) return null
  const apply = (change: Partial<TypeShape>) => guard(() => workspace.setTypeShape(id, { kind, values, fields, ...change }))
  const setField = (i: number, change: Partial<StructField>) => apply({ fields: fields.map((f, j) => (j === i ? { ...f, ...change } : f)) })
  return (
    <div className="type-shape">
      <select aria-label={`Type ${n} kind`} value={kind} disabled={locked} onChange={(e) => apply({ kind: e.target.value as TypeKind })}>
        <option value="primitive">Primitive</option>
        <option value="enum">Enum</option>
        <option value="struct">Struct</option>
      </select>
      {kind === 'enum' && (
        <textarea
          aria-label={`Type ${n} values`}
          placeholder="One value per line"
          rows={Math.max(2, values.length)}
          readOnly={locked}
          value={draft ?? values.join('\n')}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (draft === null) return
            apply({ values: draft.split('\n').map((v) => v.trim()).filter(Boolean) })
            setDraft(null)
          }}
        />
      )}
      {kind === 'struct' && (
        <>
          {fields.map((f, i) => (
            <div className="field-row" key={i}>
              <input type="text" aria-label={`Type ${n} field ${i + 1} name`} value={f.name} readOnly={locked} onChange={(e) => setField(i, { name: e.target.value })} />
              <select aria-label={`Type ${n} field ${i + 1} type`} value={f.typeId} disabled={locked} onChange={(e) => setField(i, { typeId: e.target.value })}>
                {workspace.types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name || 'Unnamed type'}
                  </option>
                ))}
              </select>
              <button type="button" aria-label={`Remove type ${n} field ${i + 1}`} disabled={locked} onClick={() => apply({ fields: fields.filter((_, j) => j !== i) })}>
                ×
              </button>
            </div>
          ))}
          {/* A new field must not default to the struct itself, which the cycle check would always reject. */}
          <button type="button" disabled={locked} onClick={() => apply({ fields: [...fields, { name: '', typeId: workspace.types.find((t) => t.id !== id)?.id ?? id }] })}>
            Add field
          </button>
        </>
      )}
    </div>
  )
}
