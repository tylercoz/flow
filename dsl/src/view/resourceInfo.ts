import type { Resource } from '../domain/Resource'
import { formatType } from '../domain/TypeExpression'
import type { Workspace } from '../domain/Workspace'
import { displayName } from './displayName'
import { portMarks } from './portMarks'

// One labelled block of the info panel; each line is one list item, so a long list stays readable.
export type InfoField = { label: string; lines: string[] }
export type ResourceInfo = { title: string; fields: InfoField[] }

const kindLabel = (kind: string): string => {
  const words = kind.replace('-', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

// Everything the model holds about one Resource, as plain text for a read-only panel. Empty values are left out, so the
// panel shows only what the text actually says. `placementId` adds the annotations written on that one placement.
export function resourceInfo(resource: Resource, workspace: Workspace, placementId?: string): ResourceInfo {
  const typeName = (id: string): string | undefined => workspace.types.find((t) => t.id === id)?.name
  const typed = (typeIds: readonly string[], nullable?: boolean): string => formatType({ typeIds, nullable: !!nullable }, typeName)
  const nameIn = (list: readonly { id: string; name: string }[], ids: readonly string[]): string[] => ids.map((id) => list.find((x) => x.id === id)?.name ?? '')
  const fields: InfoField[] = []
  const add = (label: string, lines: readonly string[]): void => {
    const kept = lines.filter((l) => l !== '')
    if (kept.length > 0) fields.push({ label, lines: kept })
  }
  add('Kind', [kindLabel(resource.kind)])
  add('Name', [resource.name])
  add('Remote', [resource.remote ?? ''])
  add('Format', [resource.format ?? ''])
  add('Path', [resource.path ?? ''])
  add('Data type', [resource.typeId ? (typeName(resource.typeId) ?? '') : ''])
  if (resource.members) add('Members', resource.members.flatMap((id) => workspace.resources.get(id)?.name ?? []))
  if (resource.entries) {
    add(
      'Entries',
      resource.entries.map((e) => {
        const type = typed(e.typeIds, e.nullable)
        return [
          e.key,
          type && ` : ${type}`,
          e.default !== undefined && ` = "${e.default}"`,
          e.options && ` [${e.options.join(', ')}]`,
          e.section && ` (section ${e.section})`,
          e.note && ` - ${e.note}`,
        ]
          .filter(Boolean)
          .join('')
      }),
    )
  }
  if (resource.showPreview !== null) add('Preview', [resource.showPreview ? 'Shown on the node' : 'Hidden'])
  add('Example', [resource.example ?? ''])
  add('Note', [resource.note])
  const definition = resource.definition
  if (definition) {
    const port = (p: (typeof definition.inputs)[number]): string => [p.name + portMarks(p), typed(p.typeIds, p.nullable) && ` : ${typed(p.typeIds, p.nullable)}`, p.validation && ` (${p.validation})`].filter(Boolean).join('')
    add('Inputs', definition.inputs.map(port))
    add('Outputs', definition.outputs.map(port))
    add('Exceptions', nameIn(workspace.exceptions, definition.exceptionIds))
    add('Log channels', nameIn(workspace.logChannels, definition.logIds))
    add('Environment variables', nameIn(workspace.environmentVariables, definition.environmentVariableIds))
    add('Configurations', definition.configurationIds.flatMap((id) => workspace.resources.get(id)?.name ?? []))
    add(
      'Local variables',
      definition.localVariables.map((v) => [v.name, typed(v.typeIds ?? [], v.nullable) && ` : ${typed(v.typeIds ?? [], v.nullable)}`, v.format && ` (format ${v.format})`].filter(Boolean).join('')),
    )
    add('Definition notes', [definition.notes])
    add('Imported from', [resource.importedFrom ?? ''])
  }
  const count = workspace.placementCount(resource.id)
  add('Placements', [count === 1 ? '1 placement' : `${count} placements`])
  add(
    'Annotations',
    workspace.annotations.filter((a) => a.targetId === resource.id || a.targetId === placementId).map((a) => `${a.kind} (${a.status}): ${a.text}`),
  )
  return { title: displayName(resource, workspace.types, 'Unnamed'), fields }
}
