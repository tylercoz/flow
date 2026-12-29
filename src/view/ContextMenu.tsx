import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { MenuItem } from './MenuModel'
import { focusFirstItem, menuKeyDown } from './menuKeys'
import { useEscapeKey } from './useEscapeKey'
interface ContextMenuProps {
  items: MenuItem[]
  /** Screen position of the pointer. */
  at: { x: number; y: number }
  onSelect: (id: string) => void
  onClose: () => void
  icon?: (id: string) => ReactNode
}
export function ContextMenu({ items, at, onSelect, onClose, icon }: ContextMenuProps) {
  const root = useRef<HTMLDivElement>(null)
  useEscapeKey(onClose)
  // The size is only known once rendered, so the menu is moved back inside the window before the first paint. It writes
  // the style directly because the position is derived from the DOM, and a state update would paint the clipped menu first.
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    el.style.left = `${Math.max(0, Math.min(at.x, window.innerWidth - el.offsetWidth))}px`
    el.style.top = `${Math.max(0, Math.min(at.y, window.innerHeight - el.offsetHeight))}px`
  }, [at, items])
  // Once, on open: `items` is a new array on most renders, so this must not depend on it or focus would jump back.
  useLayoutEffect(() => focusFirstItem(root.current), [])
  useEffect(() => {
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) onClose()
    }
    // A primary click is closed on `click`, after React's pane handler has seen the menu still open, so closing it
    // does not also open the canvas menu. Other buttons close on press, before their own context menu opens.
    const press = (e: PointerEvent) => {
      if (e.button !== 0) outside(e)
    }
    window.addEventListener('click', outside)
    window.addEventListener('pointerdown', press)
    return () => {
      window.removeEventListener('click', outside)
      window.removeEventListener('pointerdown', press)
    }
  }, [onClose])
  if (items.length === 0) return null
  return (
    <div ref={root} className="canvas-menu" role="menu" style={{ left: at.x, top: at.y }} onKeyDown={menuKeyDown} onContextMenu={(e) => e.preventDefault()}>
      <Items items={items} onSelect={onSelect} icon={icon} />
    </div>
  )
}
// Opens beside its parent item, flipped to the left or lifted when it would leave the window.
function Submenu({ label, children }: { label: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const r = el.getBoundingClientRect()
    if (r.right > window.innerWidth) {
      el.style.left = 'auto'
      el.style.right = '100%'
    }
    if (r.bottom > window.innerHeight) el.style.top = `${Math.max(window.innerHeight - r.bottom, -r.top)}px`
  }, [])
  return (
    <div ref={root} className="canvas-menu canvas-submenu" role="menu" aria-label={label}>
      {children}
    </div>
  )
}
function Items({ items, onSelect, icon }: Pick<ContextMenuProps, 'items' | 'onSelect' | 'icon'>) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <>
      {items.map((item) =>
        item.separator ? (
          <hr key={item.id} role="separator" />
        ) : (
          <div key={item.id} className="canvas-menu-entry" onMouseEnter={() => setOpen(item.children ? item.id : null)}>
            <button
              type="button"
              role="menuitem"
              disabled={item.disabled}
              aria-haspopup={item.children ? 'menu' : undefined}
              aria-expanded={item.children ? open === item.id : undefined}
              // A click opens and never toggles: hovering already opened the submenu, so a toggle closed it under the pointer.
              onClick={() => (item.children ? setOpen(item.id) : onSelect(item.id))}
            >
              {icon?.(item.id)} {item.label}
              {item.children && <span aria-hidden="true" className="canvas-menu-arrow">▸</span>}
            </button>
            {item.children && open === item.id && (
              <Submenu label={item.label}>
                <Items items={item.children} onSelect={onSelect} icon={icon} />
              </Submenu>
            )}
          </div>
        ),
      )}
    </>
  )
}
