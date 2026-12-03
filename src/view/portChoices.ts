import type { ComponentDefinition } from '../domain/ComponentDefinition'
import type { PortRole } from '../domain/Port'
import type { Workspace } from '../domain/Workspace'
import { portMarks } from './portEdit'
export const ROLE_LABELS: Record<PortRole, string> = {
  input: 'Input',
  output: 'Output',
  environment: 'Environment',
  configuration: 'Configuration',
  local: 'Local',
}
export type PortChoice = { portId: string; role: PortRole; name: string; typeName: string | null; shown: boolean }
// Every port of the component in the order the component lists them, whether or not it has a node.
export function portChoices(owner: ComponentDefinition, workspace: Workspace): PortChoice[] {
  const shown = new Set(owner.portPlacements.map((n) => n.portId))
  const typeName = (typeId: string | null) => (typeId ? (workspace.types.find((t) => t.id === typeId)?.name ?? null) : null)
  const choice = (portId: string, role: PortRole, name: string, typeId: string | null = null): PortChoice => ({
    portId,
    role,
    name,
    typeName: typeName(typeId),
    shown: shown.has(portId),
  })
  return [
    ...owner.inputs.map((p) => choice(p.id, 'input', p.name + portMarks(p), p.typeId)),
    ...owner.outputs.map((p) => choice(p.id, 'output', p.name + portMarks(p), p.typeId)),
    ...owner.environmentVariableIds.map((id) => choice(id, 'environment', workspace.environmentVariables.find((v) => v.id === id)?.name ?? '')),
    ...owner.configurationEntries().map((e) => choice(e.id, 'configuration', e.key, e.typeId)),
    ...owner.localVariables.map((v) => choice(v.id, 'local', v.name)),
  ]
}
// Matches the name, the type or the kind of port, so "env" finds every environment variable.
export function filterPortChoices(choices: readonly PortChoice[], query: string): PortChoice[] {
  const q = query.trim().toLowerCase()
  if (q === '') return [...choices]
  return choices.filter((c) => [c.name, c.typeName ?? '', ROLE_LABELS[c.role]].some((text) => text.toLowerCase().includes(q)))
}
