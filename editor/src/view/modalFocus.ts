const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'

const focusableIn = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.matches(':disabled') && el.getClientRects().length > 0)

/**
 * Ref callback for the element of a modal dialog (`aria-modal`). Moves focus into the dialog, keeps Tab inside it and
 * gives focus back to what had it before. A plain function, not a hook, so a dialog that renders conditionally can use it.
 */
export function modalRef(dialog: HTMLElement | null): (() => void) | void {
  if (!dialog) return
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  // A field with autoFocus already took focus before this ref attached; it is kept.
  if (!dialog.contains(document.activeElement)) focusableIn(dialog)[0]?.focus()
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Tab') return
    const items = focusableIn(dialog)
    const first = items[0]
    const last = items[items.length - 1]
    if (!first || !last) return
    if (e.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
      e.preventDefault()
      first.focus()
    }
  }
  dialog.addEventListener('keydown', onKeyDown)
  return () => {
    dialog.removeEventListener('keydown', onKeyDown)
    // The opener is gone when a menu item opened the dialog, and then there is nothing to give focus back to.
    if (opener?.isConnected) opener.focus()
  }
}
