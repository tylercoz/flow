import { useEffect, useState } from 'react'
import { useApp } from './AppProvider'
import { DropdownMenu } from './DropdownMenu'
import { ProjectDialog } from './ProjectDialog'
import { useStore } from './useStore'

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent)
const DISCARD = 'Discard unsaved changes?'

export function ProjectControls() {
  const { workspace, projectFiles, views } = useApp()
  useStore(workspace)
  useStore(projectFiles)
  useStore(views)
  const [dialogOpen, setDialogOpen] = useState(false)
  const dirty = projectFiles.isDirty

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
      projectFiles.save()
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
              ]),
          { label: 'Save', title: `Save (${isMac ? '⌘' : 'Ctrl+'}S)`, onSelect: () => projectFiles.save() },
          ...(views.readOnly ? [] : [{ label: 'Project details', title: 'Project name, description and dates', onSelect: () => setDialogOpen(true) }]),
        ]}
      />
      {dialogOpen && <ProjectDialog onClose={() => setDialogOpen(false)} />}
    </div>
  )
}
