import { useEffect, useRef, useState } from 'react'
import { focusFirstItem, menuKeyDown } from './menuKeys'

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
  const toggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    focusFirstItem(root.current?.querySelector('[role="menu"]') ?? null)
    const onPointerDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        // The focused item unmounts with the menu, so focus goes back to the button that opened it.
        toggle.current?.focus()
      }
      // Tab moves on to the next control, and the menu would be left open behind it.
      if (e.key === 'Tab') setOpen(false)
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
      <button ref={toggle} type="button" className={buttonClassName} title={title} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {label}
      </button>
      {open && (
        <div className={`dropdown-menu dropdown-menu-${align}${up ? ' dropdown-menu-up' : ''}`} role="menu" onKeyDown={menuKeyDown}>
          {items.map((item) => (
            <button
              type="button"
              role="menuitem"
              key={item.label}
              title={item.title}
              onClick={() => {
                // The item unmounts with the menu, so focus would fall to the page; a dialog the item opens also
                // returns focus here when it closes.
                toggle.current?.focus()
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
