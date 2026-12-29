import { useApp } from './AppProvider'
import { useStore } from './useStore'
// Shown only inside a component; goes up one level, unlike the breadcrumb, which can jump to any level.
export function BackButton() {
  const { navigator } = useApp()
  useStore(navigator)
  if (!navigator.canGoBack) return null
  return (
    <button type="button" className="back-button" onClick={() => navigator.back()}>
      Back
    </button>
  )
}
