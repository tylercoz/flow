import { useState } from 'react'
import { ANNOTATION_KINDS, ANNOTATION_STATUSES, type AnnotationFilter, type AnnotationKind, type AnnotationStatus } from '../domain/Annotation'
import type { PlacementLocation } from '../domain/PlacementLocator'
import { annotationTarget } from './annotationTarget'
import { useApp } from './AppProvider'
import { useStore } from './useStore'
const EXCERPT_LENGTH = 60
const excerpt = (text: string) => {
  const line = text.split('\n')[0]
  return line.length > EXCERPT_LENGTH ? `${line.slice(0, EXCERPT_LENGTH)}…` : line || '(empty)'
}
// Lists every Annotation of the workspace; clicking one reveals its target on the canvas.
export function AnnotationPanel({ onReveal }: { onReveal: (location: PlacementLocation) => void }) {
  const { workspace } = useApp()
  useStore(workspace)
  const [kind, setKind] = useState<AnnotationKind | ''>('')
  const [status, setStatus] = useState<AnnotationStatus | ''>('')
  const filter: AnnotationFilter = { ...(kind && { kind }), ...(status && { status }) }
  const rows = workspace.filterAnnotations(filter)
  return (
    <>
      <div className="field-row">
        <select aria-label="Filter by kind" value={kind} onChange={(e) => setKind(e.target.value as AnnotationKind | '')}>
          <option value="">All kinds</option>
          {ANNOTATION_KINDS.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value as AnnotationStatus | '')}>
          <option value="">All statuses</option>
          {ANNOTATION_STATUSES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {rows.length === 0 ? (
        <p className="inspector-empty">No annotations.</p>
      ) : (
        <ul className="resource-list">
          {rows.map((a) => {
            const target = annotationTarget(workspace, a)
            return (
              <li key={a.id} className="resource-item annotation-row" onClick={() => target.location && onReveal(target.location)}>
                <strong>{a.kind}</strong> ({a.status}) {excerpt(a.text)} <em>{target.label}</em>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
