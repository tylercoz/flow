import { useApp } from './AppProvider'
import { catalogKey } from './CatalogPanel'
import { nodeInfo } from './resourceInfo'
import { TestsSection } from './TestsSection'
import { useStore } from './useStore'

// Read-only: the text is the only editor, so this lists what the model holds and offers nothing to change.
export function ResourceInfoPanel({ nodeId, portNodeId, onClose, onCatalog }: { nodeId: string; portNodeId?: string; onClose: () => void; onCatalog: (focus: string) => void }) {
  const { project, navigator } = useApp()
  useStore(project)
  const info = nodeInfo(navigator.current, navigator.currentComponent, project.workspace, nodeId, portNodeId)
  if (!info) return null
  const link = (kind: 'type' | 'exception', name: string) =>
    name === 'none' ? (
      name
    ) : (
      <button type="button" className="catalog-link" onClick={() => onCatalog(catalogKey(kind, name))}>
        {name}
      </button>
    )
  // A line that names types or exceptions shows each name as a button that opens the catalog at that entry.
  const body = (label: string, line: string) => {
    if (label === 'Data type') return link('type', line)
    if (label === 'Exceptions') return link('exception', line)
    if (!line.startsWith('Type: ')) return line
    return (
      <>
        Type:{' '}
        {line
          .slice(6)
          .split(' | ')
          .map((n, i) => (
            <span key={n}>
              {i > 0 && ' | '}
              {link('type', n)}
            </span>
          ))}
      </>
    )
  }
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
              <dd key={i}>{body(f.label, line)}</dd>
            ))}
          </div>
        ))}
      </dl>
      {info.tests && <TestsSection key={nodeId} groups={info.tests} />}
    </aside>
  )
}
