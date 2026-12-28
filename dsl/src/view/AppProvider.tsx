import { createContext, useContext, type ReactNode } from 'react'
import type { LiveProject } from '../app/LiveProject'
import type { ProjectStorage } from '../app/ProjectStorage'
import type { TextFiles } from '../app/TextFiles'
import type { Navigator } from '../domain/Navigator'
import type { Notifier } from '../domain/Notifier'
import type { LayoutScheduler } from '../layout/LayoutScheduler'
import type { NodeSizes } from '../layout/NodeSizes'
import type { EditorBridge } from './EditorBridge'
import type { ViewportMemory } from './ViewportMemory'
export interface AppServices {
  editor: EditorBridge
  project: LiveProject
  navigator: Navigator
  layout: LayoutScheduler
  sizes: NodeSizes
  viewports: ViewportMemory
  notifier: Notifier
  files: TextFiles
  storage: Pick<ProjectStorage, 'flush'>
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
