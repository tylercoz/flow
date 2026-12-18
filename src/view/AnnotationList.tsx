import { useState } from 'react'
import { ANNOTATION_KINDS, type AnnotationKind, type AnnotationTargetKind } from '../domain/Annotation'
import { useApp } from './AppProvider'
import { useStore } from './useStore'
type Props = {
  targetId: string
  targetKind: AnnotationTargetKind
  /** The kind a new Annotation starts as; a component Resource records its assumptions as 'assumption'. */
  defaultKind: AnnotationKind
  idPrefix: string
}
// Edits the Annotations of one Resource or Placement.
export function AnnotationList({ targetId, targetKind, defaultKind, idPrefix }: Props) {
  const { workspace, views } = useApp()
  useStore(workspace)
  const disabled = views.readOnly
  const [newKind, setNewKind] = useState<AnnotationKind>(defaultKind)
  const own = workspace.annotations.filter((a) => a.targetId === targetId && a.targetKind === targetKind)
  return (
    <div role="group" aria-label="Annotations" className="annotation-list">
      {own.map((a) => (
        <div key={a.id} className="annotation-item">
          <div className="field-row">
            <select aria-label="Annotation kind" disabled={disabled} value={a.kind} onChange={(e) => workspace.updateAnnotation(a.id, { kind: e.target.value as AnnotationKind })}>
              {ANNOTATION_KINDS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <label>
              <input type="checkbox" disabled={disabled} checked={a.status === 'done'} onChange={(e) => workspace.updateAnnotation(a.id, { status: e.target.checked ? 'done' : 'open' })} /> Done
            </label>
            <button type="button" className="btn-quiet" disabled={disabled} aria-label="Remove annotation" onClick={() => workspace.removeAnnotation(a.id)}>
              ×
            </button>
          </div>
          <textarea aria-label="Annotation text" rows={2} disabled={disabled} value={a.text} onChange={(e) => workspace.updateAnnotation(a.id, { text: e.target.value })} />
        </div>
      ))}
      <div className="field-row">
        <select id={`${idPrefix}-annotation-kind`} aria-label="New annotation kind" disabled={disabled} value={newKind} onChange={(e) => setNewKind(e.target.value as AnnotationKind)}>
          {ANNOTATION_KINDS.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <button type="button" disabled={disabled} onClick={() => workspace.addAnnotation({ kind: newKind, text: '', targetId, targetKind })}>
          Add
        </button>
      </div>
    </div>
  )
}
