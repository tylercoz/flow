import { normalizeFileName } from '../app/fileNames'
import type { ProjectFile } from '../app/LiveProject'
import { useApp } from './AppProvider'
import { useStore } from './useStore'
// One tab per project file: a click opens it, a double click renames it, × deletes it, and + adds one. A tab whose file
// has an error is marked, since the problems list may be scrolled away from it.
export function FileTabs() {
  const { project, notifier } = useApp()
  useStore(project)
  const withErrors = new Set(project.diagnostics.filter((d) => d.severity === 'error').map((d) => d.range.file))
  // Asks for a name once; null when the user cancels or the name cannot be used, which a notification explains.
  const askName = (current: string, id?: string): string | null => {
    const input = window.prompt('File name', current)
    if (input === null) return null
    const name = normalizeFileName(input)
    const problem = project.nameProblem(name, id)
    if (!problem) return name
    notifier.post('file-name', problem, 'transient')
    return null
  }
  const add = (): void => {
    const name = askName(`file${project.files.length + 1}.flow`)
    if (name) project.addFile(name)
  }
  const rename = (file: ProjectFile): void => {
    const name = askName(file.name, file.id)
    if (name && name !== file.name) project.renameFile(file.id, name)
  }
  // Deleting cannot be undone, so a file with text is asked about.
  const remove = (file: ProjectFile): void => {
    if (file.text.trim() !== '' && !window.confirm(`Delete ${file.name}? This cannot be undone.`)) return
    project.removeFile(file.id)
  }
  return (
    <div className="tab-list file-tabs" role="tablist" aria-label="Files">
      {project.files.map((file) => (
        <div key={file.id} className="file-tab" role="presentation">
          <button
            type="button"
            role="tab"
            className={`tab${withErrors.has(file.name) ? ' has-errors' : ''}`}
            aria-selected={file.id === project.active.id}
            title="Double-click to rename"
            onClick={() => project.setActive(file.id)}
            onDoubleClick={() => rename(file)}
          >
            {file.name}
          </button>
          {project.files.length > 1 && (
            <button type="button" className="file-tab-delete" aria-label={`Delete ${file.name}`} onClick={() => remove(file)}>
              ×
            </button>
          )}
        </div>
      ))}
      <button type="button" className="file-tab-add" aria-label="New file" onClick={add}>
        +
      </button>
    </div>
  )
}
