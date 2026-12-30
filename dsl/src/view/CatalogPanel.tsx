import { useEffect, useRef, useState } from 'react'
import { useApp } from './AppProvider'
import { buildCatalog, filterCatalog } from './catalogInfo'
import { useStore } from './useStore'

// `focus` is the entry to scroll to, as made by catalogKey; the panel is keyed by it, so a new entry remounts the panel.
export type CatalogState = { focus?: string }

export const catalogKey = (kind: 'type' | 'exception', name: string): string => `${kind}:${name}`

const List = ({ lines }: { lines: string[] }) => (
  <ul className="catalog-lines">
    {(lines.length > 0 ? lines : ['none']).map((l) => (
      <li key={l}>{l}</li>
    ))}
  </ul>
)

// Read-only, like the info panel: the text is the only editor. `focus` is the entry to scroll to.
export function CatalogPanel({ focus, onClose }: { focus?: string; onClose: () => void }) {
  const { project } = useApp()
  useStore(project)
  const [query, setQuery] = useState('')
  const catalog = filterCatalog(buildCatalog(project.workspace), query)
  const root = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!focus) return
    const el = [...(root.current?.querySelectorAll<HTMLElement>('[data-key]') ?? [])].find((e) => e.dataset.key === focus)
    el?.scrollIntoView?.({ block: 'start' })
  }, [focus])
  return (
    <aside className="info-panel" aria-label="Types and exceptions" ref={root}>
      <header className="info-header">
        <h2>Types and exceptions</h2>
        <button type="button" className="info-close" aria-label="Close types" onClick={onClose}>
          x
        </button>
      </header>
      <input type="search" aria-label="Search types and exceptions" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
      <section className="info-fields catalog-section" aria-label="Data types">
        <h3 className="catalog-heading">Data types</h3>
        {catalog.types.map((t) => (
          <div key={t.name} className="info-field catalog-entry" data-key={catalogKey('type', t.name)}>
            <h4 className="catalog-label">
              {t.name} ({t.kind})
            </h4>
            {t.kind !== 'primitive' && <List lines={t.shape} />}
            <h4 className="catalog-label">Used by</h4>
            <List lines={t.usedBy} />
          </div>
        ))}
      </section>
      <section className="info-fields catalog-section" aria-label="Exception types">
        <h3 className="catalog-heading">Exceptions</h3>
        {catalog.exceptions.map((x) => (
          <div key={x.name} className="info-field catalog-entry" data-key={catalogKey('exception', x.name)}>
            <h4 className="catalog-label">{x.name}</h4>
            <p className="catalog-note">Note: {x.note}</p>
            <h4 className="catalog-label">Thrown by</h4>
            <List lines={x.thrownBy} />
          </div>
        ))}
      </section>
    </aside>
  )
}
