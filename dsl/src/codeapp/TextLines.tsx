import { useMemo, useState } from 'react'

const LINE_HEIGHT = 15 // px; matches .ca-lines line-height
const OVERSCAN = 40

/**
 * Read-only text that draws only the lines in view. A textarea holding a big crate's text (tokio: 3.1 MB, 25k lines)
 * cost about 500 ms of main-thread layout on open; this draws about a screenful. shortcut: the browser's find
 * cannot see lines out of view; add a search box when that is needed.
 */
export function TextLines({ text, label }: { text: string; label: string }) {
  const lines = useMemo(() => text.split('\n'), [text])
  const [top, setTop] = useState(0)
  const [height, setHeight] = useState(800)
  const first = Math.max(0, Math.floor(top / LINE_HEIGHT) - OVERSCAN)
  const last = Math.min(lines.length, Math.ceil((top + height) / LINE_HEIGHT) + OVERSCAN)
  return (
    <div className="ca-text ca-lines" role="textbox" aria-readonly="true" aria-multiline="true" aria-label={label} tabIndex={0}
      ref={(el) => { if (el && el.clientHeight && el.clientHeight !== height) setHeight(el.clientHeight) }}
      onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
      <div style={{ height: lines.length * LINE_HEIGHT, position: 'relative' }}>
        <pre style={{ position: 'absolute', top: first * LINE_HEIGHT, margin: 0 }}>{lines.slice(first, last).join('\n')}</pre>
      </div>
    </div>
  )
}
