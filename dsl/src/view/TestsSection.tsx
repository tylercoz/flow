import { useState } from 'react'
import type { TestGroups } from './testsInfo'
import { visibleTests } from './testsInfo'
function FileTests({ file, tests }: TestGroups['files'][number]) {
  const [expanded, setExpanded] = useState(false)
  const { shown, hidden } = visibleTests(tests, expanded)
  return (
    <details className="info-tests-file">
      <summary>
        {file} ({tests.length})
      </summary>
      <ul>
        {shown.map((t) => (
          <li key={t.title}>
            {t.title}
            {t.note && <span className="info-test-note">{t.note}</span>}
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <button type="button" className="info-tests-more" onClick={() => setExpanded(true)}>
          Show {hidden} more
        </button>
      )}
    </details>
  )
}
// Collapsed, so a resource with hundreds of tests does not push the rest of the panel away.
export function TestsSection({ groups }: { groups: TestGroups }) {
  return (
    <details className="info-tests">
      <summary>Tests ({groups.total})</summary>
      {groups.files.map((f) => (
        <FileTests key={f.file} {...f} />
      ))}
    </details>
  )
}
