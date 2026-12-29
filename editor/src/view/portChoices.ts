import type { ComponentDefinition } from '../domain/ComponentDefinition'
import type { PortRole } from '../domain/Port'
import type { Workspace } from '../domain/Workspace'
import { formatType, type TypeExpression } from '../domain/TypeExpression'
import { portMarks } from './portEdit'
export const ROLE_LABELS: Record<PortRole, string> = {
  input: 'Input',
  output: 'Output',
  environment: 'Environment',
  configuration: 'Configuration',
  local: 'Local',
  exception: 'Exception',
  log: 'Log',
}
// Port and ConfigEntry omit `nullable` when false.
const asType = (t: { typeIds: readonly string[]; nullable?: boolean }): TypeExpression => ({ typeIds: t.typeIds, nullable: !!t.nullable })
export type PortChoice = { portId: string; role: PortRole; name: string; typeName: string | null; shown: boolean }
// Every port of the component in the order the component lists them, whether or not it has a node.
export function portChoices(owner: ComponentDefinition, workspace: Workspace): PortChoice[] {
  const shown = new Set(owner.portPlacements.map((n) => n.portId))
  const nameOf = (id: string) => workspace.types.find((t) => t.id === id)?.name
  const typeName = (type: TypeExpression) => formatType(type, nameOf) || null
  const choice = (portId: string, role: PortRole, name: string, type: TypeExpression = { typeIds: [], nullable: false }): PortChoice => ({
    portId,
    role,
    name,
    typeName: typeName(type),
    shown: shown.has(portId),
  })
  return [
    ...owner.inputs.map((p) => choice(p.id, 'input', p.name + portMarks(p), asType(p))),
    ...owner.outputs.map((p) => choice(p.id, 'output', p.name + portMarks(p), asType(p))),
    ...owner.exceptionIds.map((id) => choice(id, 'exception', workspace.exceptions.find((e) => e.id === id)?.name ?? '')),
    ...owner.logIds.map((id) => choice(id, 'log', workspace.logChannels.find((l) => l.id === id)?.name ?? '')),
    ...owner.environmentVariableIds.map((id) => choice(id, 'environment', workspace.environmentVariables.find((v) => v.id === id)?.name ?? '')),
    ...owner.configurationEntries().map((e) => choice(e.id, 'configuration', e.key, asType(e))),
    ...owner.localVariables.map((v) => choice(v.id, 'local', v.name, { typeIds: v.typeIds ?? [], nullable: !!v.nullable })),
  ]
}
// Matches the name, the type or the kind of port, so "env" finds every environment variable.
export function filterPortChoices(choices: readonly PortChoice[], query: string): PortChoice[] {
  const q = query.trim().toLowerCase()
  if (q === '') return [...choices]
  return choices.filter((c) => [c.name, c.typeName ?? '', ROLE_LABELS[c.role]].some((text) => text.toLowerCase().includes(q)))
}
