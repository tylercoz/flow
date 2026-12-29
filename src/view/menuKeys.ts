import type { KeyboardEvent as ReactKeyboardEvent } from 'react'

const ITEM = '[role="menuitem"]:not(:disabled)'

/** The enabled items of one menu, without those of a submenu nested inside it. */
const itemsOf = (menu: Element): HTMLElement[] => [...menu.querySelectorAll<HTMLElement>(ITEM)].filter((el) => el.closest('[role="menu"]') === menu)

/** Focuses the first enabled item of a menu, so the keyboard can take over as soon as it opens. */
export function focusFirstItem(menu: Element | null): void {
  if (menu) itemsOf(menu)[0]?.focus()
}

/**
 * Arrow-key navigation for a role="menu" element, as `onKeyDown`: Up and Down wrap around, Home and End jump to the
 * ends, Right opens a submenu and Left returns to the item that opened it.
 */
export function menuKeyDown(e: ReactKeyboardEvent<HTMLElement>): void {
  const target = e.target as HTMLElement
  const menu = target.closest('[role="menu"]')
  if (!menu) return
  const items = itemsOf(menu)
  const at = items.indexOf(target)
  const focus = (i: number) => {
    e.preventDefault()
    items[(i + items.length) % items.length]?.focus()
  }
  switch (e.key) {
    case 'ArrowDown':
      return focus(at + 1)
    case 'ArrowUp':
      return focus(at < 0 ? -1 : at - 1)
    case 'Home':
      return focus(0)
    case 'End':
      return focus(-1)
    case 'ArrowRight':
      if (target.getAttribute('aria-haspopup') !== 'menu') return
      e.preventDefault()
      target.click()
      // The submenu renders after the click, so it can only be focused once React has committed it.
      requestAnimationFrame(() => focusFirstItem(target.parentElement?.querySelector('[role="menu"]') ?? null))
      return
    case 'ArrowLeft': {
      // Only a submenu has a parent item to go back to.
      const parent = menu.closest('.canvas-menu-entry')?.querySelector<HTMLElement>(':scope > [role="menuitem"]')
      if (!parent) return
      e.preventDefault()
      parent.focus()
    }
  }
}
