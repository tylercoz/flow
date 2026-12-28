import { useApp } from './AppProvider'
import { useStore } from './useStore'
// One tab per top-level diagram declared in the text.
export function DiagramTabs() {
  const { project, navigator } = useApp()
  useStore(project)
  useStore(navigator)
  const viewing = navigator.root
  return (
    <div className="tab-list diagram-tabs" role="tablist" aria-label="Diagrams">
      {project.diagrams.map(({ name, diagram }) => (
        <button key={diagram.id} type="button" role="tab" className="tab" aria-selected={diagram.id === viewing.id} onClick={() => navigator.openDiagram(diagram.id)}>
          {name || 'Untitled'}
        </button>
      ))}
    </div>
  )
}
