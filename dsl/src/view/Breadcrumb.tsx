import { useApp } from './AppProvider'
import { useStore } from './useStore'
// Subscribes to the project as well as the Navigator: the path holds ids only, so an edit of the text changes the project.
export function Breadcrumb() {
  const { project, navigator } = useApp()
  useStore(project)
  useStore(navigator)
  const trail = navigator.trail()
  const rootName = project.diagrams.find((d) => d.diagram === navigator.root)?.name
  const labels = [rootName || 'Untitled', ...trail.map((r) => r.name || 'Untitled')]
  return (
    <nav aria-label="Diagram path">
      <ol className="breadcrumb">
        {labels.map((label, index) => {
          const isCurrent = index === labels.length - 1
          return (
            <li key={index}>
              <button type="button" aria-current={isCurrent ? 'page' : undefined} disabled={isCurrent} onClick={() => navigator.navigateTo(index)}>
                {label}
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
