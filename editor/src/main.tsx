import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Bundled rather than fetched from a font CDN so the local-first app renders the same offline.
import '@fontsource-variable/roboto-mono'
import './index.css'
import App from './App.tsx'
import { History } from './domain/History'
import { Navigator } from './domain/Navigator'
import { Notifier } from './domain/Notifier'
import { TimerScheduler } from './domain/Scheduler'
import { UuidGenerator } from './domain/IdGenerator'
import { ViewState } from './domain/ViewState'
import { AutoSaver } from './persistence/AutoSaver'
import { ClipboardStore } from './persistence/ClipboardStore'
import { BrowserFileTransfer, readTextFile } from './persistence/FileTransfer'
import { ProjectImporter } from './persistence/ProjectImporter'
import { browserFileSaver } from './persistence/ProjectFileSaver'
import { LocalStorageRepository } from './persistence/LocalStorageRepository'
import { ProjectFiles } from './persistence/ProjectFiles'
import { WorkspaceLoader } from './persistence/WorkspaceLoader'
import { WorkspaceSerializer } from './persistence/WorkspaceSerializer'
import { AppProvider } from './view/AppProvider'
import { EditorLauncher } from './view/EditorLauncher'

async function main() {
  const ids = new UuidGenerator()
  const scheduler = new TimerScheduler()
  const notifier = new Notifier(scheduler)
  const serializer = new WorkspaceSerializer()
  const repository = new LocalStorageRepository(window.localStorage)
  const { workspace, canSave } = await new WorkspaceLoader(repository, serializer, ids, notifier).load()
  const navigator = new Navigator(workspace)
  const history = new History(workspace, navigator)
  history.start()
  const views = new ViewState(workspace.lock)
  const fileTransfer = new BrowserFileTransfer()
  const projectFiles = new ProjectFiles(workspace, serializer, history, navigator, notifier, fileTransfer, browserFileSaver(fileTransfer), ids)

  const importer = new ProjectImporter(serializer, { readText: async (accept) => (await readTextFile(accept))?.text ?? null })
  // Saving after a failed load would overwrite stored data the user may still recover (requirement 5.5).
  if (canSave) new AutoSaver(workspace, serializer, repository, notifier, scheduler).start()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <AppProvider services={{ workspace, navigator, history, notifier, scheduler, projectFiles, importer, views, clipboard: new ClipboardStore(), launcher: new EditorLauncher() }}>
        <App />
      </AppProvider>
    </StrictMode>,
  )
}

// Only PersistenceError is handled (inside the loader); anything else is a bug and must surface.
main().catch((error: unknown) => {
  console.error(error)
  throw error
})
