import { describe, expect, it } from 'vitest'
import { RESOURCE_KINDS } from '../domain/ResourceKinds'
import { menuFor, parseAction, type MenuItem } from './MenuModel'

const ctx = { readOnly: false, hasParent: true, canPaste: true }
const place = (resourceKind: Parameters<typeof menuFor>[0] extends infer T ? (T extends { resourceKind: infer K } ? K : never) : never, selectedCount = 1) =>
  ({ kind: 'placement', resourceKind, selectedCount }) as const
const find = (items: MenuItem[], id: string) => items.find((i) => i.id === id)
const ids = (items: MenuItem[]) => items.map((i) => i.id)

describe('menuFor', () => {
  it('is empty when read-only for every target', () => {
    const ro = { ...ctx, readOnly: true }
    expect(menuFor(place('database', 3), ro)).toEqual([])
    expect(menuFor({ kind: 'link' }, ro)).toEqual([])
    expect(menuFor({ kind: 'canvas' }, ro)).toEqual([])
  })

  it('lists the placement actions with Edit only for editable kinds', () => {
    expect(ids(menuFor(place('database'), ctx))).toEqual(['rename', 'duplicate', 'copy', 'delete', 'find', 'bring-up', 'transform'])
    for (const k of ['component', 'configuration', 'directory', 'library'] as const) expect(find(menuFor(place(k), ctx), 'edit')?.label).toBe('Edit')
  })

  it('disables Bring up without a parent', () => {
    expect(find(menuFor(place('user'), { ...ctx, hasParent: false }), 'bring-up')?.disabled).toBe(true)
    expect(find(menuFor(place('user'), ctx), 'bring-up')?.disabled).toBeFalsy()
  })

  it('transforms to every kind except the current one and component', () => {
    const children = find(menuFor(place('database'), ctx), 'transform')!.children!
    const expected = Object.keys(RESOURCE_KINDS).filter((k) => k !== 'database' && k !== 'component').map((k) => `transform:${k}`)
    expect(ids(children)).toEqual(expected)
    expect(find(children, 'transform:input-object')?.label).toBe('Input object')
  })

  it('has no Transform for a component', () => {
    expect(find(menuFor(place('component'), ctx), 'transform')).toBeUndefined()
  })

  it('offers Align from two selected nodes and Distribute from three', () => {
    expect(find(menuFor(place('user', 1), ctx), 'align')).toBeUndefined()
    const two = menuFor(place('user', 2), ctx)
    expect(ids(find(two, 'align')!.children!)).toEqual(['align:left', 'align:right', 'align:top', 'align:bottom', 'align:centreH', 'align:centreV'])
    expect(find(two, 'distribute')).toBeUndefined()
    expect(ids(find(menuFor(place('user', 3), ctx), 'distribute')!.children!)).toEqual(['distribute:x', 'distribute:y'])
  })

  it('offers Edit label and Delete for a link', () => {
    expect(menuFor({ kind: 'link' }, ctx).map((i) => [i.id, i.label])).toEqual([['edit-label', 'Edit label'], ['delete-link', 'Delete']])
  })

  it('offers add resource, add shape and Paste on the canvas', () => {
    const items = menuFor({ kind: 'canvas' }, ctx)
    expect(ids(find(items, 'add')!.children!)).toEqual(Object.keys(RESOURCE_KINDS).map((k) => `add:${k}`))
    expect(find(find(items, 'add')!.children!, 'add:component')?.label).toBe('Component')
    expect(find(items, 'add-shape')!.children!.map((i) => [i.id, i.label])).toEqual([['add-shape:box', 'Box'], ['add-shape:diamond', 'Diamond'], ['add-shape:frame', 'Frame']])
    expect(find(items, 'paste')?.disabled).toBeFalsy()
    expect(find(menuFor({ kind: 'canvas' }, { ...ctx, canPaste: false }), 'paste')?.disabled).toBe(true)
  })
})

describe('parseAction', () => {
  it('splits type and argument', () => {
    expect(parseAction('rename')).toEqual({ type: 'rename' })
    expect(parseAction('transform:input-object')).toEqual({ type: 'transform', arg: 'input-object' })
  })
})
describe('menuFor a shape', () => {
  it('offers the reduced list, with align and distribute by selection size', () => {
    expect(ids(menuFor({ kind: 'shape', selectedCount: 1 }, ctx))).toEqual(['rename', 'duplicate', 'copy', 'delete'])
    expect(ids(menuFor({ kind: 'shape', selectedCount: 3 }, ctx))).toEqual(['rename', 'duplicate', 'copy', 'delete', 'align', 'distribute'])
    expect(menuFor({ kind: 'shape', selectedCount: 3 }, { ...ctx, readOnly: true })).toEqual([])
  })
})
