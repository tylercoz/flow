import { createContext, useContext, type ReactNode } from 'react'
import type { History } from '../domain/History'
import type { Navigator } from '../domain/Navigator'
import type { Notifier } from '../domain/Notifier'
import type { Scheduler } from '../domain/Scheduler'
import type { ViewState } from '../domain/ViewState'
import type { Workspace } from '../domain/Workspace'
import type { ClipboardStore } from '../persistence/ClipboardStore'
import type { ProjectFiles } from '../persistence/ProjectFiles'
import type { ProjectImporter } from '../persistence/ProjectImporter'
import type { EditorLauncher } from './EditorLauncher'

interface AppServices {
  workspace: Workspace
  navigator: Navigator
  history: History
  notifier: Notifier
  scheduler: Scheduler
  projectFiles: ProjectFiles
  importer: ProjectImporter
  views: ViewState
  clipboard: ClipboardStore
  launcher: EditorLauncher
}

const AppContext = createContext<AppServices | null>(null)

export function AppProvider({ services, children }: { services: AppServices; children: ReactNode }) {
  return <AppContext.Provider value={services}>{children}</AppContext.Provider>
}

export function useApp(): AppServices {
  const services = useContext(AppContext)
  // A missing provider is a wiring bug in the composition root, not a runtime condition.
  if (!services) throw new Error('useApp must be used inside AppProvider')
  return services
}
