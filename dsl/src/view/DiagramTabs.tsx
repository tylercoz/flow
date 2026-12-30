import { useApp } from './AppProvider'
import { tabGroups } from './tabGroups'
import { useStore } from './useStore'
// One tab per ordinary diagram declared in the text. End-to-end diagrams sit in a collapsed Tests group, one list per spec file.
export function DiagramTabs() {
  const { project, navigator } = useApp()
  useStore(project)
  useStore(navigator)
  const viewing = navigator.root
  const { main, e2e } = tabGroups(project.diagrams)
  const viewingE2e = e2e.some((g) => g.diagrams.some((d) => d.diagram.id === viewing.id))
  return (
    <div className="diagram-bar">
      <div className="tab-list diagram-tabs" role="tablist" aria-label="Diagrams">
        {main.map(({ name, diagram }) => (
          <button key={diagram.id} type="button" role="tab" className="tab" aria-selected={diagram.id === viewing.id} onClick={() => navigator.openDiagram(diagram.id)}>
            {name || 'Untitled'}
          </button>
        ))}
      </div>
      {e2e.length > 0 && (
        <details className={`e2e-group${viewingE2e ? ' viewing' : ''}`}>
          <summary>Tests ({e2e.reduce((n, g) => n + g.diagrams.length, 0)})</summary>
          <div className="e2e-menu">
            {e2e.map((g) => (
              <div key={g.file} role="group" aria-label={g.file}>
                <div className="e2e-file">{g.file}</div>
                {g.diagrams.map(({ name, diagram }) => (
                  <button key={diagram.id} type="button" className="e2e-item" aria-pressed={diagram.id === viewing.id} onClick={() => navigator.openDiagram(diagram.id)}>
                    {name || 'Untitled'}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}
