import { useEffect, useRef, useState } from 'react'
import type { ComponentDefinition } from '../domain/ComponentDefinition'
import { useApp } from './AppProvider'
import { filterPortChoices, portChoices, ROLE_LABELS } from './portChoices'
import { useStore } from './useStore'
interface PortVisibilityListProps {
  owner: ComponentDefinition
  disabled: boolean
  onShow: (portId: string) => void
  onHide: (portId: string) => void
}
// Ports are hidden inside a component until shown here; the list stays open so several can be toggled.
export function PortVisibilityList({ owner, disabled, onShow, onHide }: PortVisibilityListProps) {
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
      <button type="button" aria-haspopup="true" aria-expanded={open} title="Show or hide ports" onClick={() => setOpen(!open)}>
        Ports
      </button>
      {open && (
        <div className="dropdown-menu dropdown-menu-right port-visibility" role="group" aria-label="Port visibility">
          <input type="search" aria-label="Search ports" placeholder="Search ports" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
          {choices.map((c) => (
            <label key={c.portId} className="port-choice" title={c.shown ? 'Hide this port' : 'Show this port'}>
              <input type="checkbox" checked={c.shown} disabled={disabled} aria-label={`Show ${c.name || 'Unnamed'}`} onChange={() => (c.shown ? onHide(c.portId) : onShow(c.portId))} />
              {/* The role names are also the names of the colour variables in index.css. */}
              <span className="port-swatch" style={{ background: `var(--${c.role})` }} role="img" aria-label={ROLE_LABELS[c.role]} />
              <span className="port-choice-name">{c.name || 'Unnamed'}</span>
              {c.typeName && <span className="port-choice-type">{c.typeName}</span>}
            </label>
          ))}
          {choices.length === 0 && <p className="port-visibility-empty">{query.trim() ? 'No ports match' : 'This component has no ports'}</p>}
        </div>
      )}
    </div>
  )
}
