import ELK from 'elkjs/lib/elk-api'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Bundled rather than fetched from a font CDN so the app renders the same offline.
import '@fontsource-variable/roboto-mono'
import '@xyflow/react/dist/style.css'
import './index.css'
import App from './App'
import { ModeSwitch } from './codeapp/ModeSwitch'
import { LiveProject } from './app/LiveProject'
import { ProjectStorage } from './app/ProjectStorage'
import { STARTER_FILES } from './app/starter'
import { BrowserTextFiles } from './app/TextFiles'
import { Navigator } from './domain/Navigator'
import { Notifier } from './domain/Notifier'
import { TimerScheduler } from './domain/Scheduler'
import { ElkLayoutEngine } from './layout/ElkLayoutEngine'
import { LayoutGraphBuilder } from './layout/LayoutGraphBuilder'
import { LayoutScheduler } from './layout/LayoutScheduler'
import { NodeSizes } from './layout/NodeSizes'
import { AppProvider } from './view/AppProvider'
import { EditorBridge } from './view/EditorBridge'
import { ViewportMemory } from './view/ViewportMemory'
const scheduler = new TimerScheduler()
const notifier = new Notifier(scheduler)
const storage = new ProjectStorage(window.localStorage, scheduler, notifier)
// An empty file is a saved project too (the user cleared it), so only null falls back to the starter.
const project = new LiveProject(storage.load() ?? [...STARTER_FILES], storage)
const navigator = new Navigator(project)
// Before the chart hears of a new workspace, the Navigator leaves a level the text no longer has.
project.onSwap(() => navigator.reconcile())
const sizes = new NodeSizes()
// ELK runs in a worker so a large diagram does not stall typing.
const elk = new ELK({ workerFactory: () => new Worker(new URL('elkjs/lib/elk-worker.min.js', import.meta.url)) })
const layout = new LayoutScheduler(new LayoutGraphBuilder(sizes), new ElkLayoutEngine(elk), scheduler)
// A timer may never fire in a page that is closing, so the last edit is written now.
window.addEventListener('pagehide', () => storage.flush())
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') storage.flush()
})
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider services={{ project, navigator, layout, sizes, viewports: new ViewportMemory(), notifier, files: new BrowserTextFiles(), storage, editor: new EditorBridge() }}>
      <ModeSwitch legacy={<App />} />
    </AppProvider>
  </StrictMode>,
)
