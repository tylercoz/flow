import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../../index.css'
import { CodeChart } from '../CodeChart'
import { demoList } from './demoList'

// Dev-only page for the browser test; the app never links to it and the production build skips it.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CodeChart factList={demoList} />
  </StrictMode>,
)