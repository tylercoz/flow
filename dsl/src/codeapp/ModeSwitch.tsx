import { lazy, Suspense, useState, type ReactNode } from 'react'
import './codeapp.css'

const CodeApp = lazy(() => import('./CodeApp'))
type Mode = 'code' | 'dsl'
const KEY = 'flow-mode'

/** Strangler switch: the old DSL app stays whole beside the new Code mode, which opens first. */
export function ModeSwitch({ legacy }: { legacy: ReactNode }) {
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem(KEY) === 'dsl' ? 'dsl' : 'code'))
  const choose = (m: Mode) => { localStorage.setItem(KEY, m); setMode(m) }
  return (
    <div className="mode-root">
      <nav className="mode-switch" aria-label="Mode">
        <button type="button" aria-pressed={mode === 'code'} onClick={() => choose('code')}>Code</button>
        <button type="button" aria-pressed={mode === 'dsl'} onClick={() => choose('dsl')}>DSL app</button>
      </nav>
      <div className="mode-body">
        {mode === 'dsl' ? legacy : <Suspense fallback={null}><CodeApp /></Suspense>}
      </div>
    </div>
  )
}
