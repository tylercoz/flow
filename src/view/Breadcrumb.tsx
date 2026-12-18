import { useApp } from './AppProvider'
import { useStore } from './useStore'

// Subscribes to the Workspace as well as the Navigator: the path holds ids only,
// so a rename changes the Workspace, not the Navigator.
export function Breadcrumb() {
  const { workspace, navigator, launcher } = useApp()
  useStore(workspace)
  useStore(navigator)
  const trail = navigator.trail()

  const rootName = workspace.diagrams.find((d) => d.diagram === navigator.root)?.name
  const labels = [rootName || 'Untitled', ...trail.map((r) => r.name || 'Untitled')]
  return (
    <nav aria-label="Diagram path">
      <ol className="breadcrumb">
        {labels.map((label, index) => {
          const isCurrent = index === labels.length - 1
          // Index 0 is the root label; every later entry is a component whose definition the click opens.
          const component = index > 0 ? trail[index - 1] : undefined
          const onClick = () => {
            if (!isCurrent) navigator.navigateTo(index)
            if (component) launcher.openDefinition(component.id)
          }
          return (
            <li key={index}>
              <button type="button" aria-current={isCurrent ? 'page' : undefined} disabled={isCurrent && !component} onClick={onClick}>
                {label}
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
