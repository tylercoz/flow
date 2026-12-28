import { STARTER } from '../app/starter'
import { useApp } from './AppProvider'
import { useStore } from './useStore'
const REPLACE = 'Replace the current text? The editor keeps it in its undo history.'
// New, Import and Export. Import reads a text file as a new project; the text it replaces is asked about first.
export function ProjectBar() {
  const { project, files, notifier } = useApp()
  useStore(project)
  const replace = (text: string): void => {
    if (project.text.trim() !== '' && !window.confirm(REPLACE)) return
    project.setText(text)
  }
  const importFile = async (): Promise<void> => {
    try {
      const file = await files.pick()
      if (file) replace(file.text)
    } catch (e) {
      notifier.post('import', `Could not read the file: ${e instanceof Error ? e.message : String(e)}`, 'transient')
    }
  }
  return (
    <div className="project-bar">
      <button type="button" onClick={() => replace(STARTER)}>
        New
      </button>
      <button type="button" onClick={() => void importFile()}>
        Import
      </button>
      <button type="button" onClick={() => files.download(project.workspace.project.name, project.text)}>
        Export
      </button>
    </div>
  )
}
