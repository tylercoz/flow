import { useEffect, useRef, useState } from 'react'
import type { ComponentDefinition } from '../domain/ComponentDefinition'
import { useApp } from './AppProvider'
import { filterPortChoices, portChoices, ROLE_LABELS } from './portChoices'
import { useStore } from './useStore'
interface PortPickerProps {
  owner: ComponentDefinition
  onShow: (portId: string) => void
  onHide: (portId: string) => void
}
// Ports are hidden inside a component until chosen here. Choosing a shown port hides it again.
export function PortPicker({ owner, onShow, onHide }: PortPickerProps) {
  const { workspace } = useApp()
  useStore(workspace)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = () => {
      setOpen(false)
      setQuery('')
    }
    const onPointerDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])
  const choices = filterPortChoices(portChoices(owner, workspace), query)
  return (
    <div className="dropdown" ref={root}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} title="Choose which ports to show" onClick={() => setOpen(!open)}>
        Ports
      </button>
      {open && (
        <div className="dropdown-menu dropdown-menu-right port-picker" role="menu">
          <input type="search" aria-label="Search ports" placeholder="Search ports" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
          {choices.map((c) => (
            <button
              type="button"
              role="menuitem"
              key={c.portId}
              className="port-choice"
              title={c.shown ? 'Hide this port' : 'Show this port'}
              onClick={() => {
                if (c.shown) onHide(c.portId)
                else onShow(c.portId)
                setOpen(false)
                setQuery('')
              }}
            >
              {/* The role names are also the names of the colour variables in index.css. */}
              <span className="port-swatch" style={{ background: `var(--${c.role})` }} role="img" aria-label={ROLE_LABELS[c.role]} />
              <span className="port-choice-name">{c.name || 'Unnamed'}</span>
              {c.typeName && <span className="port-choice-type">{c.typeName}</span>}
            </button>
          ))}
          {choices.length === 0 && <p className="port-picker-empty">{query.trim() ? 'No ports match' : 'This component has no ports'}</p>}
        </div>
      )}
    </div>
  )
}
