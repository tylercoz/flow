import { DEFAULT_FILE, uniqueFileNames } from '../app/fileNames'
import { STARTER } from '../app/starter'
import type { SourceFile } from '../language/compileSource'
import { useApp } from './AppProvider'
import { useStore } from './useStore'
const REPLACE = 'Replace the project? Its files are replaced by the new ones; a file with the same name keeps its undo history.'
// New project, Import and Export. Import reads the chosen text files as a new project; the files it replaces are asked about first.
export function ProjectBar() {
  const { project, files, notifier } = useApp()
  useStore(project)
  const replace = (next: SourceFile[]): void => {
    if (project.files.some((f) => f.text.trim() !== '') && !window.confirm(REPLACE)) return
    project.replace(next)
  }
  const importFiles = async (): Promise<void> => {
    try {
      const picked = await files.pick()
      if (picked.length === 0) return
      const names = uniqueFileNames(picked.map((f) => f.name))
      replace(picked.map((f, i) => ({ name: names[i], text: f.text })))
    } catch (e) {
      notifier.post('import', `Could not read the file: ${e instanceof Error ? e.message : String(e)}`, 'transient')
    }
  }
  return (
    <div className="project-bar">
      <button type="button" onClick={() => replace([{ name: DEFAULT_FILE, text: STARTER }])}>
        New project
      </button>
      <button type="button" onClick={() => void importFiles()}>
        Import
      </button>
      <button type="button" onClick={() => project.files.forEach((f) => files.download(f.name, f.text))}>
        Export
      </button>
    </div>
  )
}
