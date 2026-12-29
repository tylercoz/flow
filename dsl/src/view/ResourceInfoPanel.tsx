import { useApp } from './AppProvider'
import { resourceInfo } from './resourceInfo'
import { useStore } from './useStore'

// Read-only: the text is the only editor, so this lists what the model holds and offers nothing to change.
export function ResourceInfoPanel({ placementId, onClose }: { placementId: string; onClose: () => void }) {
  const { project, navigator } = useApp()
  useStore(project)
  const resource = navigator.current.resourceOf(placementId)
  if (!resource) return null
  const info = resourceInfo(resource, project.workspace, placementId)
  return (
    <aside className="info-panel" aria-label="Resource information">
      <header className="info-header">
        <h2>{info.title}</h2>
        <button type="button" className="info-close" aria-label="Close information" onClick={onClose}>
          x
        </button>
      </header>
      <dl className="info-fields">
        {info.fields.map((f) => (
          <div key={f.label} className="info-field">
            <dt>{f.label}</dt>
            {f.lines.map((line, i) => (
              <dd key={i}>{line}</dd>
            ))}
          </div>
        ))}
      </dl>
    </aside>
  )
}
