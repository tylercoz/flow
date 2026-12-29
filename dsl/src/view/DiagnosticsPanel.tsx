import { useApp } from './AppProvider'
import { useStore } from './useStore'
// Every problem in the files, each a button that opens its file and moves the editor to it, and a layout failure, which has no place in the text.
export function DiagnosticsPanel() {
  const { project, editor, layout } = useApp()
  useStore(project)
  useStore(layout)
  const items = project.diagnostics
  // With one file, its name would only repeat on every line.
  const showFile = project.files.length > 1
  if (items.length === 0 && !layout.error) {
    return (
      <section className="diagnostics" aria-label="Problems">
        <p className="diagnostics-empty">No problems</p>
      </section>
    )
  }
  return (
    <section className="diagnostics" aria-label="Problems">
      <ul>
        {items.map((d, i) => (
          <li key={i} className={`diagnostic-${d.severity}`}>
            <button type="button" onClick={() => editor.reveal(d.range)}>
              <span className="diagnostic-position">
                {showFile && d.range.file ? `${d.range.file}:` : ''}
                {d.range.line}:{d.range.column}
              </span>
              {d.message}
            </button>
          </li>
        ))}
        {layout.error && (
          <li className="diagnostic-warning">
            <span className="diagnostic-message">The chart could not be laid out: {layout.error}</span>
          </li>
        )}
      </ul>
    </section>
  )
}
