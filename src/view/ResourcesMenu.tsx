import { useEffect, useRef, useState } from 'react'
import { ResourcesPanel } from './ResourcesPanel'
// Not a DropdownMenu: the panel must stay open while a Resource is renamed or found.
export function ResourcesMenu({ onFind }: { onFind: (resourceId: string) => void }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])
  return (
    <div className="dropdown" ref={root}>
      <button type="button" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}>
        Resources
      </button>
      {open && (
        <div className="dropdown-menu dropdown-menu-right resources-popover" role="region" aria-label="Resources">
          <ResourcesPanel onFind={onFind} />
        </div>
      )}
    </div>
  )
}
