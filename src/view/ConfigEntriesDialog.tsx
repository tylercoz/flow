import { useCallback, useEffect, useRef, useState } from 'react'
import type { NewConfigEntry } from '../domain/ConfigEntry'
import { DomainError } from '../domain/DomainError'
import { useApp } from './AppProvider'
import { format as formatConfig } from '../persistence/ConfigFileCodec'
import { downloadText, readTextFile } from '../persistence/FileTransfer'
import { formatForFileName, parseConfigImport } from './configImport'
import { groupBySection, matchEnvVariable, nextAfterEnter } from './entryEdit'
import { FocusGroup } from './FocusGroup'
import { modalRef } from './modalFocus'
import { TypePicker } from './TypePicker'
import { useEscapeKey } from './useEscapeKey'
import { useStore } from './useStore'
const parseOptions = (text: string): string[] | undefined => {
  const list = text.split(/[,\n]/).map((s) => s.trim()).filter(Boolean)
  return list.length ? list : undefined
}
// Keeps the raw text locally so a typed trailing comma is not stripped by the parse/join round trip.
function OptionsField({ label, options, onChange }: { label: string; options: readonly string[] | undefined; onChange: (options: string[] | undefined) => void }) {
  const [draft, setDraft] = useState((options ?? []).join(', '))
  // An external change (undo) replaces the text; the user's own edits parse back to the same list.
  const external = (options ?? []).join('\u0000') !== (parseOptions(draft) ?? []).join('\u0000')
  if (external) setDraft((options ?? []).join(', '))
  return <input aria-label={label} placeholder="Allowed values (comma separated)" value={draft} onChange={(e) => { setDraft(e.target.value); onChange(parseOptions(e.target.value)) }} />
}
export function ConfigEntriesDialog({ resourceId, onClose }: { resourceId: string; onClose: () => void }) {
  const { workspace, notifier, views } = useApp()
  useStore(workspace)
  useStore(views)
  useEscapeKey(onClose)
  const root = useRef<HTMLDivElement | null>(null)
  // Stable, because a new ref function per render would re-run modalRef and move focus on every keystroke.
  const attach = useCallback((el: HTMLDivElement | null) => {
    root.current = el
    return modalRef(el)
  }, [])
  const focusIndex = useRef<number | null>(null)
  useEffect(() => {
    if (focusIndex.current === null) return
    root.current?.querySelector<HTMLElement>(`[data-key-index="${focusIndex.current}"]`)?.focus()
    focusIndex.current = null
  })
  const resource = workspace.resources.get(resourceId)
  // A removed Resource (e.g. via undo) leaves nothing to edit.
  if (!resource?.entries) return null
  const entries = resource.entries
  const format = (resource.format ?? '').toLowerCase().replace(/^\./, '')
  const hasSections = format === 'ini' || format === 'toml'
  const set = (next: readonly NewConfigEntry[]) => {
    try {
      // Re-matched on every change so editing a key also updates the Environment Variable mark.
      workspace.setConfigEntries(resourceId, matchEnvVariable(next, workspace.environmentVariables))
    } catch (e) {
      if (!(e instanceof DomainError)) throw e
      notifier.post('config-entries', e.message, 'transient')
    }
  }
  const importFile = async () => {
    try {
      const file = await readTextFile('.env,.ini,text/plain')
      if (!file) return
      const r = parseConfigImport(file.text, formatForFileName(file.name), entries)
      // Sections are only accepted once the configuration's format is ini.
      if (r.hasSections && !format) resource.setFormat('ini')
      set(r.entries)
      if (r.skipped > 0) notifier.post('config-import', `Skipped ${r.skipped} unreadable lines.`, 'transient')
    } catch (e) {
      notifier.post('config-import', `Could not read the file: ${e instanceof Error ? e.message : String(e)}`, 'transient')
    }
  }
  const exportFile = () => {
    const fileFormat = hasSections ? 'ini' : 'env'
    downloadText(`${resource.name || 'configuration'}.${fileFormat}`, formatConfig(entries, fileFormat), 'text/plain')
  }
  const groups = groupBySection(entries)
  const showHeadings = entries.some((e) => e.section)
  return (
    <div className="dialog-backdrop">
      <div ref={attach} className="dialog dialog-wide" role="dialog" aria-modal="true" aria-label={`Edit ${resource.name || 'configuration'}`}>
        <FocusGroup className="dialog-fields">
          {groups.map((group) => (
            <div key={group.section}>
              {showHeadings && group.section && <h3 className="config-section">{group.section}</h3>}
              {group.items.map(({ entry, index: i }) => {
                const update = (change: Partial<typeof entry>) => set(entries.map((x, j) => (j === i ? { ...x, ...change } : x)))
                return (
                  <div className="field-row config-entry" key={entry.id}>
                    {/* A textarea so a long key can wrap; newlines are dropped to keep the key single-line as the input did. */}
                    <textarea
                      rows={1}
                      className="config-key"
                      data-key-index={i}
                      aria-label={`Entry ${i + 1} key`}
                      placeholder="Key"
                      value={entry.key}
                      onChange={(e) => update({ key: e.target.value.replace(/\n/g, '') })}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter' || e.shiftKey) return
                        e.preventDefault()
                        const r = nextAfterEnter(entries, i)
                        focusIndex.current = r.focusIndex
                        if (r.entries.length !== entries.length) set(r.entries)
                      }}
                    />
                    {entry.definesEnvVariableId && <span className="badge">defines {workspace.environmentVariables.find((v) => v.id === entry.definesEnvVariableId)?.name}</span>}
                    <TypePicker label={`Entry ${i + 1} type`} value={{ typeIds: entry.typeIds, nullable: !!entry.nullable }} onChange={(t) => update({ typeIds: [...t.typeIds], nullable: t.nullable || undefined })} />
                    <OptionsField label={`Entry ${i + 1} allowed values`} options={entry.options} onChange={(options) => update({ options })} />
                    {entry.options?.length ? (
                      <select aria-label={`Entry ${i + 1} default`} value={entry.default ?? ''} onChange={(e) => update({ default: e.target.value || undefined })}>
                        <option value="">No default</option>
                        {entry.options.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input aria-label={`Entry ${i + 1} default`} placeholder="Default" value={entry.default ?? ''} onChange={(e) => update({ default: e.target.value || undefined })} />
                    )}
                    {hasSections && <input aria-label={`Entry ${i + 1} section`} placeholder="Section" value={entry.section ?? ''} onChange={(e) => update({ section: e.target.value || undefined })} />}
                    <textarea rows={1} aria-label={`Entry ${i + 1} note`} placeholder="Note" value={entry.note} onChange={(e) => update({ note: e.target.value })} />
                    <button type="button" className="remove-row" aria-label={`Remove entry ${i + 1}`} onClick={() => set(entries.filter((_, j) => j !== i))}>
                      ×
                    </button>
                  </div>
                )
              })}
            </div>
          ))}
        </FocusGroup>
        {!views.readOnly && (
          <>
            <button type="button" onClick={() => set([...entries, { key: '', typeIds: [], note: '' }])}>
              Add entry
            </button>
            <button type="button" onClick={importFile}>
              Import
            </button>
          </>
        )}
        <button type="button" onClick={exportFile}>
          Export
        </button>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}
