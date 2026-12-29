import { useEffect, useState } from 'react'
import { useApp } from './AppProvider'
import { DropdownMenu } from './DropdownMenu'
import { PersistenceError } from '../persistence/PersistenceError'
import type { ImportSource } from '../persistence/ProjectImporter'
import { IMPORT_NOTICE_KEY, ImportDialog } from './ImportDialog'
import { ProjectDialog } from './ProjectDialog'
import { useStore } from './useStore'

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent)
const DISCARD = 'Discard unsaved changes?'

export function ProjectControls() {
  const { workspace, projectFiles, views, importer, notifier } = useApp()
  useStore(workspace)
  useStore(projectFiles)
  useStore(views)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [importSource, setImportSource] = useState<ImportSource | null>(null)
  const dirty = projectFiles.isDirty

  const startImport = async () => {
    try {
      setImportSource(await importer.read())
    } catch (e) {
      if (!(e instanceof PersistenceError)) throw e
      notifier.post(IMPORT_NOTICE_KEY, e.message, 'transient')
    }
  }

  useEffect(() => {
    document.title = `${dirty ? '• ' : ''}${workspace.project.name || 'Untitled project'} - Flow`
  })

  useEffect(() => {
    // The browser shows its own generic text; setting returnValue is what triggers the prompt.
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!projectFiles.isDirty) return
      e.preventDefault()
      e.returnValue = ''
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 's' || e.shiftKey || e.altKey || (isMac ? !e.metaKey : !e.ctrlKey)) return
      // Replaces the browser's own save-page dialog.
      e.preventDefault()
      void projectFiles.save()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [projectFiles])

  const confirmDiscard = () => !projectFiles.isDirty || window.confirm(DISCARD)

  return (
    <div className="project-controls">
      <DropdownMenu
        label={`${dirty ? '• ' : ''}${workspace.project.name || 'Untitled project'}`}
        items={[
          // New and Open replace the project, which a read-only view refuses; saving only reads it.
          ...(views.readOnly
            ? []
            : [
                { label: 'New', onSelect: () => confirmDiscard() && projectFiles.newProject() },
                { label: 'Open', onSelect: () => confirmDiscard() && void projectFiles.open() },
                { label: 'Import components…', title: 'Copy components from another project file', onSelect: () => void startImport() },
              ]),
          { label: 'Save', title: `Save (${isMac ? '⌘' : 'Ctrl+'}S)`, onSelect: () => void projectFiles.save() },
          { label: 'Save As', title: 'Save to a file you choose', onSelect: () => void projectFiles.saveAs() },
          ...(views.readOnly ? [] : [{ label: 'Project details', title: 'Project name, description and dates', onSelect: () => setDialogOpen(true) }]),
        ]}
      />
      {dialogOpen && <ProjectDialog onClose={() => setDialogOpen(false)} />}
      {importSource && <ImportDialog source={importSource} onClose={() => setImportSource(null)} />}
    </div>
  )
}
