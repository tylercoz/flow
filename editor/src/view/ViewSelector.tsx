import { useEffect, useRef, useState } from 'react'
import { VIEW_OPTIONS, VIEW_OPTION_IDS } from '../domain/ViewState'
import { useApp } from './AppProvider'
import { useStore } from './useStore'
// A picker of what the diagram shows. It reuses the dropdown styles but holds checkboxes, which DropdownMenu's
// action items cannot, and stays open while several are toggled.
export function ViewSelector() {
  const { views } = useApp()
  useStore(views)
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
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        View
      </button>
      {open && (
        // Right-aligned: with Catalogs hidden in View Mode this button sits at the window's right edge.
        <div className="dropdown-menu dropdown-menu-right" role="menu">
          {VIEW_OPTION_IDS.map((option) => (
            <label key={option} className="view-option">
              <input type="checkbox" checked={views.isOn(option)} onChange={(e) => views.setOption(option, e.target.checked)} />
              {VIEW_OPTIONS[option].label}
            </label>
          ))}
        </div>
      )}
    </div>
  )
}
