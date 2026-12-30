import { useEffect, useRef, useState } from 'react'
import { useApp } from './AppProvider'
import { buildCatalog, filterCatalog, splitTypeText } from './catalogInfo'
import { useStore } from './useStore'

// `focus` is the entry to scroll to, as made by catalogKey; the panel is keyed by it, so a new entry remounts the panel.
export type CatalogState = { focus?: string }

export const catalogKey = (kind: 'type' | 'exception', name: string): string => `${kind}:${name}`

const List = ({ lines, known, onJump }: { lines: string[]; known: ReadonlySet<string>; onJump: (name: string) => void }) => (
  <ul className="catalog-lines">
    {(lines.length > 0 ? lines : ['none']).map((l) => (
      <li key={l}>
        {splitTypeText(l, known).map((p, i) =>
          p.name ? (
            <button key={i} type="button" className="catalog-link" onClick={() => onJump(p.name!)}>
              {p.text}
            </button>
          ) : (
            p.text
          ),
        )}
      </li>
    ))}
  </ul>
)

// Read-only, like the info panel: the text is the only editor. `focus` is the entry to scroll to.
export function CatalogPanel({ focus, onClose }: { focus?: string; onClose: () => void }) {
  const { project } = useApp()
  useStore(project)
  const [query, setQuery] = useState('')
  const all = buildCatalog(project.workspace)
  const catalog = filterCatalog(all, query)
  const known = new Set(all.types.map((t) => t.name))
  const root = useRef<HTMLElement>(null)
  // An object, so a jump to the entry already shown still scrolls.
  const [target, setTarget] = useState<{ key?: string }>({ key: focus })
  // The filter is cleared in the same update, so the entry exists by the time the effect runs.
  const jump = (name: string): void => {
    setQuery('')
    setTarget({ key: catalogKey('type', name) })
  }
  useEffect(() => {
    if (!target.key) return
    const el = [...(root.current?.querySelectorAll<HTMLElement>('[data-key]') ?? [])].find((e) => e.dataset.key === target.key)
    el?.scrollIntoView?.({ block: 'start' })
  }, [target])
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
          <div key={t.name} className={`info-field catalog-entry${target.key === catalogKey('type', t.name) ? ' catalog-target' : ''}`} data-key={catalogKey('type', t.name)}>
            <h4 className="catalog-label">
              {t.name} ({t.kind})
            </h4>
            {t.kind !== 'primitive' && <List lines={t.shape} known={known} onJump={jump} />}
            <h4 className="catalog-label">Used by</h4>
            <List lines={t.usedBy} known={known} onJump={jump} />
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
            <List lines={x.thrownBy} known={new Set()} onJump={jump} />
          </div>
        ))}
      </section>
    </aside>
  )
}
