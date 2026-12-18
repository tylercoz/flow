import { RESOURCE_KINDS, type ResourceKind } from '../domain/ResourceKinds'
import { SHAPE_KINDS } from '../domain/Shape'
import { KIND_LABELS, SHAPE_LABELS } from './kindLabels'

export type MenuItem = { id: string; label: string; disabled?: boolean; separator?: boolean; children?: MenuItem[] }
export type MenuTarget =
  | { kind: 'placement'; resourceKind: ResourceKind; selectedCount: number }
  | { kind: 'shape'; selectedCount: number }
  | { kind: 'link' }
  | { kind: 'canvas' }
export type MenuContext = { readOnly: boolean; hasParent: boolean; canPaste: boolean }

const EDITABLE: readonly ResourceKind[] = ['component', 'configuration', 'directory', 'library']
const ALIGN: readonly (readonly [string, string])[] = [
  ['left', 'Left'],
  ['right', 'Right'],
  ['top', 'Top'],
  ['bottom', 'Bottom'],
  ['centreH', 'Centre horizontally'],
  ['centreV', 'Centre vertically'],
]
const DISTRIBUTE: readonly (readonly [string, string])[] = [
  ['x', 'Horizontally'],
  ['y', 'Vertically'],
]
const item = (id: string, label: string, extra: Partial<MenuItem> = {}): MenuItem => ({ id, label, ...extra })
const submenu = (id: string, label: string, children: MenuItem[]): MenuItem => item(id, label, { children })

function placementMenu(target: Extract<MenuTarget, { kind: 'placement' }>, ctx: MenuContext): MenuItem[] {
  const { resourceKind, selectedCount } = target
  const items = [item('rename', 'Rename')]
  if (EDITABLE.includes(resourceKind)) items.push(item('edit', 'Edit'))
  items.push(item('duplicate', 'Duplicate'), item('copy', 'Copy'), item('delete', 'Delete'), item('find', 'Find'))
  items.push(item('bring-up', 'Bring up one level', { disabled: !ctx.hasParent }))
  // A component's ports and members are tied to its definition, so it cannot change kind.
  if (resourceKind !== 'component') {
    const kinds = (Object.keys(RESOURCE_KINDS) as ResourceKind[]).filter((k) => k !== resourceKind && k !== 'component')
    items.push(submenu('transform', 'Transform', kinds.map((k) => item(`transform:${k}`, KIND_LABELS[k]))))
  }
  return [...items, ...arrangeItems(selectedCount)]
}
function arrangeItems(selectedCount: number): MenuItem[] {
  const items: MenuItem[] = []
  if (selectedCount >= 2) items.push(submenu('align', 'Align', ALIGN.map(([m, label]) => item(`align:${m}`, label))))
  if (selectedCount >= 3) items.push(submenu('distribute', 'Distribute', DISTRIBUTE.map(([a, label]) => item(`distribute:${a}`, label))))
  return items
}

// An empty list in a read-only view (13.4); ids double as action names the component looks up.
export function menuFor(target: MenuTarget, ctx: MenuContext): MenuItem[] {
  if (ctx.readOnly) return []
  switch (target.kind) {
    case 'placement':
      return placementMenu(target, ctx)
    case 'shape':
      // A Shape has no Resource, so Edit, Find and Transform do not apply, and it lives on one Level only.
      return [item('rename', 'Rename'), item('duplicate', 'Duplicate'), item('copy', 'Copy'), item('delete', 'Delete'), ...arrangeItems(target.selectedCount)]
    case 'link':
      return [item('edit-label', 'Edit label'), item('delete-link', 'Delete')]
    case 'canvas':
      return [
        submenu('add', 'Add resource', (Object.keys(RESOURCE_KINDS) as ResourceKind[]).map((k) => item(`add:${k}`, KIND_LABELS[k]))),
        submenu('add-shape', 'Add shape', SHAPE_KINDS.map((k) => item(`add-shape:${k}`, SHAPE_LABELS[k]))),
        item('paste', 'Paste', { disabled: !ctx.canPaste }),
      ]
  }
}

export function parseAction(id: string): { type: string; arg?: string } {
  const i = id.indexOf(':')
  return i < 0 ? { type: id } : { type: id.slice(0, i), arg: id.slice(i + 1) }
}
