import { useEffect } from 'react'

// Listens on window so Escape works wherever focus is inside the dialog, or nowhere in particular.
export function useEscapeKey(onEscape: () => void) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onEscape()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onEscape])
}
