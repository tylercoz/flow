import { useEffect, useRef, useState } from 'react'

interface DropdownMenuProps {
  label: string
  title?: string
  /** Which edge of the button the menu lines up with; use "right" for buttons at the window's right edge. */
  align?: 'left' | 'right'
  /** Opens the menu above the button, for buttons at the bottom of a panel. */
  up?: boolean
  buttonClassName?: string
  items: readonly { label: string; title?: string; onSelect: () => void }[]
}

export function DropdownMenu({ label, title, align = 'left', up, buttonClassName, items }: DropdownMenuProps) {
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
      <button type="button" className={buttonClassName} title={title} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {label}
      </button>
      {open && (
        <div className={`dropdown-menu dropdown-menu-${align}${up ? ' dropdown-menu-up' : ''}`} role="menu">
          {items.map((item) => (
            <button
              type="button"
              role="menuitem"
              key={item.label}
              title={item.title}
              onClick={() => {
                setOpen(false)
                item.onSelect()
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
