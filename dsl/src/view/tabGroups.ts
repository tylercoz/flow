import type { TopDiagram } from '../domain/Workspace'
export type E2eFileGroup = { file: string; diagrams: TopDiagram[] }
export type TabGroups = { main: TopDiagram[]; e2e: E2eFileGroup[] }
// Ordinary diagrams keep the tab strip; end-to-end diagrams go to a group per spec file, in the order the text lists them.
export function tabGroups(diagrams: readonly TopDiagram[]): TabGroups {
  const e2e: E2eFileGroup[] = []
  for (const d of diagrams) {
    if (!d.e2e) continue
    const group = e2e.find((g) => g.file === d.e2e!.file)
    if (group) group.diagrams.push(d)
    else e2e.push({ file: d.e2e.file, diagrams: [d] })
  }
  return { main: diagrams.filter((d) => !d.e2e), e2e }
}
