import { useApp } from './AppProvider'
import { useStore } from './useStore'
const ARROW = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': true } as const
// Back goes out of the open component; Forward goes back into the one just left.
export function LevelControls() {
  const { navigator } = useApp()
  useStore(navigator)
  return (
    <div className="header-action history-controls">
      <button type="button" aria-label="Back" title="Back (out of component)" disabled={!navigator.canGoBack} onClick={() => navigator.back()}>
        <svg {...ARROW}>
          <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z" />
        </svg>
      </button>
      <button type="button" aria-label="Forward" title="Forward (into component)" disabled={!navigator.canGoForward} onClick={() => navigator.forward()}>
        <svg {...ARROW}>
          <path d="M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8-8-8z" />
        </svg>
      </button>
    </div>
  )
}
