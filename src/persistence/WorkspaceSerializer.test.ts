import { describe, expect, it } from 'vitest'
import { connect } from '../domain/testing/connect'
import { Workspace } from '../domain/Workspace'
import { PersistenceError } from './PersistenceError'
import { WorkspaceSerializer } from './WorkspaceSerializer'

const serializer = new WorkspaceSerializer()
const diagram = (id: string, placements: unknown[] = [], links: unknown[] = [], shapes: unknown[] = []) => ({
  id,
  viewport: { x: 0, y: 0, zoom: 1 },
  placements,
  shapes,
  links,
})
const placement = (id: string, resourceId: string) => ({ id, resourceId, position: { x: 1, y: 2 } })
// A component Resource.
// Every port gets one default node, named `<port id>-node`, unless `over.portNodes` says otherwise.
const componentResource = (id: string, over: Record<string, unknown> = {}, child = diagram(`${id}-d`)) => {
  const ports = [...((over.inputs ?? []) as { id: string }[]), ...((over.outputs ?? []) as { id: string }[])]
  return {
    id,
    kind: 'component',
    name: '',
    typeId: null,
    component: {
      inputs: [],
      outputs: [],
      portNodes: ports.map((p) => ({ id: `${p.id}-node`, portId: p.id, position: null })),
      notes: '',
      exceptionIds: [],
      logIds: [],
      environmentVariableIds: [],
      configurationIds: [],
      localVariables: [],
      diagram: child,
      ...over,
    },
  }
}
const configResource = (id: string) => ({ id, kind: 'configuration', name: '', typeId: null, format: '', entries: [], component: null })
const port = (id: string) => ({ id, name: id, typeIds: [] })
const valid = (root = diagram('root'), resources: unknown[] = [], over: Record<string, unknown> = {}) => ({
  schemaVersion: 18,
  project: { name: 'P', description: '', createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z' },
  types: [],
  exceptions: [],
  logs: [],
  environmentVariables: [],
  resources,
  diagrams: [{ name: 'Diagram 1', diagram: root }],
  ...over,
})

describe('WorkspaceSerializer', () => {
  it('round-trips a serialized Workspace through deserialize', () => {
    let n = 0
    const ws = Workspace.empty({ next: () => `id${++n}` })
    const a = ws.createPlacedResource(ws.root, { kind: 'component', name: 'a' }, { x: 0, y: 0 })
    const b = ws.createPlacedResource(ws.root, { kind: 'component', name: 'b' }, { x: 5, y: 5 })
    connect(ws, ws.root, a, b)
    const snapshot = serializer.serialize(ws)
    expect(serializer.deserialize(JSON.parse(JSON.stringify(snapshot)))).toEqual(snapshot)
  })

  it('saves and loads a Link from a component side handle to a database', () => {
    const ws = Workspace.empty({ next: () => crypto.randomUUID() })
    const c = ws.createPlacedResource(ws.root, { kind: 'component', name: 'C' }, { x: 0, y: 0 })
    const db = ws.createPlacedResource(ws.root, { kind: 'database', name: 'D' }, { x: 5, y: 5 })
    ws.root.addLink(c.id, db.id, 'right', 'left')
    const snapshot = serializer.serialize(ws)
    expect(serializer.deserialize(JSON.parse(JSON.stringify(snapshot)))).toEqual(snapshot)
  })
  it('serializes exactly the Workspace snapshot, including viewports', () => {
    const ws = Workspace.empty({ next: (() => { let n = 0; return () => `s${++n}` })() })
    ws.root.setViewport({ x: 3, y: 4, zoom: 2 })
    ws.createPlacedResource(ws.root, { kind: 'component', name: 'a' }, { x: 1, y: 1 })
    expect(serializer.serialize(ws)).toEqual(ws.toSnapshot())
    expect(serializer.serialize(ws).schemaVersion).toBe(18)
    expect(serializer.serialize(ws).diagrams[0].diagram.viewport).toEqual({ x: 3, y: 4, zoom: 2 })
  })

  it('round-trips the multiple and optional flags and loads ports saved without them', () => {
    const flagged = { ...port('p'), multiple: true, optional: true }
    const raw = valid(diagram('root'), [componentResource('c', { inputs: [flagged, port('q')] })])
    const inputs = serializer.deserialize(JSON.parse(JSON.stringify(raw))).resources[0].component!.inputs
    expect(inputs).toEqual([flagged, port('q')])
    expect(inputs[1]).not.toHaveProperty('multiple')
  })
  it('round-trips port validation and loads ports saved without it', () => {
    const checked = { ...port('p'), validation: 'must be positive' }
    const raw = valid(diagram('root'), [componentResource('c', { inputs: [checked, port('q')] })])
    const inputs = serializer.deserialize(JSON.parse(JSON.stringify(raw))).resources[0].component!.inputs
    expect(inputs).toEqual([checked, port('q')])
    expect(inputs[1]).not.toHaveProperty('validation')
  })
  it('rejects port validation that is not text', () => {
    const raw = valid(diagram('root'), [componentResource('c', { inputs: [{ ...port('p'), validation: 3 }] })])
    expect(() => serializer.deserialize(raw)).toThrow(PersistenceError)
  })
  it('rejects a port flag that is not a boolean', () => {
    const raw = valid(diagram('root'), [componentResource('c', { inputs: [{ ...port('p'), optional: 'yes' }] })])
    expect(() => serializer.deserialize(raw)).toThrow(PersistenceError)
  })
  it('round-trips Link bend points and loads Links saved without them', () => {
    let n = 0
    const ws = Workspace.empty({ next: () => `id${++n}` })
    const a = ws.createPlacedResource(ws.root, { kind: 'component', name: 'a' }, { x: 0, y: 0 })
    const b = ws.createPlacedResource(ws.root, { kind: 'component', name: 'b' }, { x: 5, y: 5 })
    const link = connect(ws, ws.root, a, b)
    expect(serializer.serialize(ws).diagrams[0].diagram.links[0].waypoints).toBeUndefined()
    link.setWaypoints([{ x: 1, y: 2 }, { x: 3, y: 4 }])
    const snapshot = serializer.serialize(ws)
    expect(snapshot.diagrams[0].diagram.links[0].waypoints).toEqual([{ x: 1, y: 2 }, { x: 3, y: 4 }])
    expect(serializer.deserialize(JSON.parse(JSON.stringify(snapshot)))).toEqual(snapshot)
  })

  it('rejects malformed Link bend points', () => {
    const a = componentResource('a', { outputs: [port('o')] })
    const b = componentResource('b', { inputs: [port('i')] })
    const link = { id: 'l', name: '', sourceId: 'p1', targetId: 'p2', sourcePortId: 'o', targetPortId: 'i' }
    const ps = [placement('p1', 'a'), placement('p2', 'b')]
    for (const bad of ['x', [1], [{ x: 1 }], [{ x: 1, y: 'y' }]]) {
      expect(() => serializer.deserialize(valid(diagram('r', ps, [{ ...link, waypoints: bad }]), [a, b]))).toThrow(PersistenceError)
    }
  })

  it('round-trips a Placement size and loads data saved without one', () => {
    const resources = [componentResource('a')]
    const sized = { ...placement('p', 'a'), size: { width: 200, height: 80 } }
    expect(serializer.deserialize(valid(diagram('r', [sized]), resources)).diagrams[0].diagram.placements[0].size).toEqual({ width: 200, height: 80 })
    expect(serializer.deserialize(valid(diagram('r', [placement('p', 'a')]), resources)).diagrams[0].diagram.placements[0].size).toBeUndefined()
  })

  it('round-trips one Resource shared by Placements in two Diagrams, and an unplaced Resource', () => {
    const shared = componentResource('s')
    const host = componentResource('h', {}, diagram('h-d', [placement('inner', 's')]))
    const raw = valid(diagram('r', [placement('p1', 's'), placement('p2', 'h')]), [shared, host, componentResource('unplaced')])
    expect(serializer.deserialize(JSON.parse(JSON.stringify(raw)))).toEqual(raw)
  })

  describe('shapes', () => {
    const shape = (id: string, over: Record<string, unknown> = {}) => ({ id, kind: 'box', name: id, position: { x: 1, y: 2 }, ...over })
    const withShapes = (shapes: unknown[], links: unknown[] = []) => valid(diagram('root', [], links, shapes))
    it('round-trips shapes and Links that end on them', () => {
      const link = { id: 'l', name: '', sourceId: 'a', targetId: 'b', sourcePortId: 'right', targetPortId: 'left' }
      const raw = withShapes([shape('a'), shape('b', { kind: 'diamond', size: { width: 150, height: 90 } })], [link])
      expect(serializer.deserialize(raw)).toEqual(raw)
    })
    describe('frames', () => {
      const frame = (members?: string[], id = 'f') => ({ id, kind: 'frame', name: '', position: { x: 0, y: 0 }, ...(members && { members }) })
      const box = { id: 'b', kind: 'box', name: '', position: { x: 0, y: 0 } }
      it('round-trips members and loads a frame saved without them', () => {
        const loaded = serializer.deserialize(withShapes([frame(['b']), box])).diagrams[0].diagram.shapes!
        expect(loaded[0].members).toEqual(['b'])
        expect(serializer.deserialize(withShapes([frame(), box])).diagrams[0].diagram.shapes![0].members).toBeUndefined()
      })
      it.each([
        ['an unknown member', [frame(['x'])]],
        ['a self reference', [frame(['f'])]],
        ['members on a box', [{ ...box, members: ['f'] }, frame()]],
      ])('rejects %s', (_, shapes) => {
        expect(() => serializer.deserialize(withShapes(shapes))).toThrow()
      })
      it('rejects a Link to a frame', () => {
        const link = { id: 'l', name: '', sourceId: 'b', targetId: 'f', sourcePortId: 'right', targetPortId: 'left' }
        expect(() => serializer.deserialize(withShapes([frame(), box], [link]))).toThrow()
      })
    })
    it('loads a Diagram saved without shapes', () => {
      const old = { ...diagram('root'), shapes: undefined }
      expect(serializer.deserialize(valid(old as unknown as ReturnType<typeof diagram>)).diagrams[0].diagram.shapes).toEqual([])
    })
    it('rejects an unknown kind, a duplicate node id and a Link to a missing side', () => {
      expect(() => serializer.deserialize(withShapes([shape('a', { kind: 'circle' })]))).toThrow(PersistenceError)
      expect(() => serializer.deserialize(withShapes([shape('a'), shape('a')]))).toThrow(/Duplicate node id/)
      const bad = { id: 'l', name: '', sourceId: 'a', targetId: 'a2', sourcePortId: 'middle', targetPortId: 'left' }
      expect(() => serializer.deserialize(withShapes([shape('a'), shape('a2')], [bad]))).toThrow(PersistenceError)
    })
  })

  it('drops unknown extra fields', () => {
    const raw = { ...valid(), extra: 1 }
    expect(serializer.deserialize(raw)).toEqual(valid())
  })

  it('keeps types and port type references', () => {
    const typed = [{ id: 'p', name: 'o', typeIds: ['t1'] }]
    const raw = valid(diagram('r'), [componentResource('a', { outputs: typed })], { types: [{ id: 't1', name: 'number' }] })
    expect(serializer.deserialize(raw)).toEqual(raw)
  })
  it('loads types saved without a kind as primitives, and keeps enum and struct shapes', () => {
    const old = serializer.deserialize(valid(diagram('r'), [], { types: [{ id: 't1', name: 'number' }] }))
    expect(old.types).toEqual([{ id: 't1', name: 'number' }])
    const types = [
      { id: 't1', name: 'number' },
      { id: 'e', name: 'color', kind: 'enum', values: ['red'] },
      { id: 's', name: 'point', kind: 'struct', fields: [{ name: 'x', typeId: 't1' }] },
    ]
    expect(serializer.deserialize(valid(diagram('r'), [], { types })).types).toEqual(types)
  })
  it('rejects a struct field naming a missing type, and a struct that contains itself', () => {
    const struct = (typeId: string) => [{ id: 's', name: 'p', kind: 'struct', fields: [{ name: 'x', typeId }] }]
    expect(() => serializer.deserialize(valid(diagram('r'), [], { types: struct('ghost') }))).toThrow(PersistenceError)
    expect(() => serializer.deserialize(valid(diagram('r'), [], { types: struct('s') }))).toThrow(PersistenceError)
  })
  it('rejects a port that names a missing type', () => {
    const typed = [{ id: 'p', name: 'o', typeIds: ['ghost'] }]
    expect(() => serializer.deserialize(valid(diagram('r'), [componentResource('a', { outputs: typed })]))).toThrow(PersistenceError)
  })
  it('keeps exceptions and the exception ids of component Resources', () => {
    const raw = valid(diagram('r'), [componentResource('a', { exceptionIds: ['e1'] })], { exceptions: [{ id: 'e1', name: 'NotFound' }] })
    expect(serializer.deserialize(raw)).toEqual(raw)
  })
  it('rejects a component Resource that names a missing exception', () => {
    expect(() => serializer.deserialize(valid(diagram('r'), [componentResource('a', { exceptionIds: ['ghost'] })]))).toThrow(PersistenceError)
  })
  it('loads a save without `logs` as an empty catalog', () => {
    const old: Record<string, unknown> = valid(diagram('r'), [componentResource('a', { logIds: undefined })])
    delete old.logs
    expect(serializer.deserialize(old).logs).toEqual([])
  })
  it('keeps log channels and rejects a component naming a missing one', () => {
    const raw = valid(diagram('r'), [componentResource('a', { logIds: ['l1'] })], { logs: [{ id: 'l1', name: 'audit' }] })
    expect(serializer.deserialize(raw)).toEqual(raw)
    expect(() => serializer.deserialize(valid(diagram('r'), [componentResource('a', { logIds: ['ghost'] })]))).toThrow(PersistenceError)
  })
  it('keeps environment variables and the variable ids of component Resources', () => {
    const raw = valid(diagram('r'), [componentResource('a', { environmentVariableIds: ['v1'], portNodes: [{ id: 'n1', portId: 'v1', position: null }] })], {
      environmentVariables: [{ id: 'v1', name: 'DATABASE_URL' }],
    })
    expect(serializer.deserialize(raw)).toEqual(raw)
  })
  it('keeps the configuration ids of component Resources', () => {
    const raw = valid(diagram('r'), [componentResource('a', { configurationIds: ['cfg'] }), configResource('cfg')])
    expect(serializer.deserialize(raw)).toEqual(raw)
  })
  it('loads a save from before components had configurations as having none', () => {
    const raw = valid(diagram('r'), [componentResource('a', { configurationIds: undefined })])
    const loaded = serializer.deserialize(raw)
    expect(loaded.resources[0].component?.configurationIds).toEqual([])
  })
  it('keeps the log ids of component Resources and accepts a Link to a log port node', () => {
    const link = { id: 'l', name: '', sourceId: 'in1-node', targetId: 'log-node', sourcePortId: 'right', targetPortId: 'left' }
    const raw = valid(diagram('r'), [
      componentResource('a', { inputs: [port('in1')], logIds: ['log1'], portNodes: [{ id: 'in1-node', portId: 'in1', position: null }, { id: 'log-node', portId: 'log1', position: null }] }, diagram('a-d', [], [link])),
    ], { logs: [{ id: 'log1', name: 'audit' }] })
    expect(serializer.deserialize(raw)).toEqual(raw)
  })
  it('loads a save from before logs existed as having none', () => {
    const raw = valid(diagram('r'), [componentResource('a', { logIds: undefined })])
    expect(serializer.deserialize(raw).resources[0].component?.logIds).toEqual([])
  })
  it('keeps port nodes for the entries of a listed configuration, and accepts a save that lacks them', () => {
    const config = { ...configResource('cfg'), entries: [{ id: 'e1', key: 'A', typeIds: [], note: '' }] }
    const withNode = valid(diagram('r'), [componentResource('a', { configurationIds: ['cfg'], portNodes: [{ id: 'n1', portId: 'e1', position: null }] }), config])
    expect(serializer.deserialize(withNode)).toEqual(withNode)
    expect(() => serializer.deserialize(valid(diagram('r'), [componentResource('a', { configurationIds: ['cfg'] }), config]))).not.toThrow()
  })
  it('loads entries saved without options, default, section or defined variable, and keeps the new fields', () => {
    const old = { id: 'e1', key: 'A', typeIds: [], note: '' }
    const next = { id: 'e2', key: 'B', typeIds: [], note: '', options: ['x'], default: 'x', section: 's', definesEnvVariableId: 'v1' }
    const raw = valid(diagram('r'), [{ ...configResource('cfg'), format: 'ini', entries: [old, next] }], { environmentVariables: [{ id: 'v1', name: 'V' }] })
    expect(serializer.deserialize(raw)).toEqual(raw)
  })
  it('rejects an entry that defines an unknown environment variable', () => {
    const entry = { id: 'e1', key: 'A', typeIds: [], note: '', definesEnvVariableId: 'ghost' }
    expect(() => serializer.deserialize(valid(diagram('r'), [{ ...configResource('cfg'), entries: [entry] }]))).toThrow(PersistenceError)
  })
  it('rejects a port node for an entry of a configuration the component does not list', () => {
    const config = { ...configResource('cfg'), entries: [{ id: 'e1', key: 'A', typeIds: [], note: '' }] }
    expect(() => serializer.deserialize(valid(diagram('r'), [componentResource('a', { portNodes: [{ id: 'n1', portId: 'e1', position: null }] }), config]))).toThrow(PersistenceError)
  })
  it('rejects a component Resource that names a missing configuration', () => {
    expect(() => serializer.deserialize(valid(diagram('r'), [componentResource('a', { configurationIds: ['ghost'] })]))).toThrow(PersistenceError)
  })
  it('rejects a component Resource that names a resource that is not a configuration', () => {
    const database = { id: 'db', kind: 'database', name: '', typeId: null, component: null }
    expect(() => serializer.deserialize(valid(diagram('r'), [componentResource('a', { configurationIds: ['db'] }), database]))).toThrow(PersistenceError)
  })
  describe('port nodes', () => {
    const ports = { inputs: [port('in')], outputs: [port('out')] }
    const link = (id: string, sourceId: string, targetId: string, sourcePortId: string, targetPortId: string) => ({
      id,
      name: '',
      sourceId,
      targetId,
      sourcePortId,
      targetPortId,
    })
    // Component `a` holds a database placed as `p`; its own ports are `in` and `out`.
    const withLinks = (links: unknown[], over: Record<string, unknown> = {}) =>
      valid(diagram('r'), [
        componentResource('a', { ...ports, ...over }, diagram('a-d', [placement('p', 'db')], links)),
        { id: 'db', kind: 'database', name: '', typeId: null, component: null },
      ])
    it('keeps several nodes per port, their positions, and Links on port nodes', () => {
      const portNodes = [
        { id: 'in-node', portId: 'in', position: { x: 1, y: 2 } },
        { id: 'in-copy', portId: 'in', position: null },
        { id: 'out-node', portId: 'out', position: null },
      ]
      const raw = withLinks(
        [link('l1', 'in-node', 'p', 'right', 'left'), link('l2', 'in-copy', 'p', 'right', 'left'), link('l3', 'p', 'out-node', 'right', 'left')],
        { portNodes },
      )
      expect(serializer.deserialize(raw)).toEqual(raw)
    })
    it('rejects a Link whose end is neither a Placement nor a port node of the component', () => {
      expect(() => serializer.deserialize(withLinks([link('l', 'ghost', 'p', 'right', 'left')]))).toThrow(PersistenceError)
    })
    it('rejects a Link that ends at an input port node or starts at an output port node', () => {
      expect(() => serializer.deserialize(withLinks([link('l', 'p', 'in-node', 'right', 'left')]))).toThrow(PersistenceError)
      expect(() => serializer.deserialize(withLinks([link('l', 'out-node', 'p', 'right', 'left')]))).toThrow(PersistenceError)
    })
    it('rejects a port node id as a node on the root', () => {
      const raw = valid(diagram('r', [], [link('l', 'in-node', 'out-node', 'right', 'left')]), [componentResource('a', ports)])
      expect(() => serializer.deserialize(raw)).toThrow(PersistenceError)
    })
    it('rejects a node for a port the component does not have', () => {
      const portNodes = [...componentResource('a', ports).component.portNodes, { id: 'x', portId: 'ghost', position: null }]
      expect(() => serializer.deserialize(withLinks([], { portNodes }))).toThrow(PersistenceError)
    })
    it('loads a version 16 save with the unlinked port nodes hidden and the linked ones kept', () => {
      const portNodes = [
        { id: 'in-node', portId: 'in', position: null },
        { id: 'out-node', portId: 'out', position: { x: 3, y: 4 } },
      ]
      const old = { ...withLinks([link('l1', 'in-node', 'p', 'right', 'left')], { portNodes }), schemaVersion: 16 }
      const loaded = serializer.deserialize(old)
      expect(loaded.schemaVersion).toBe(18)
      expect(loaded.resources.find((r) => r.id === 'a')!.component!.portNodes).toEqual([portNodes[0]])
    })
    it('keeps a port that has no node, which is a hidden port', () => {
      const raw = withLinks([], { portNodes: [{ id: 'in-node', portId: 'in', position: null }] })
      expect(serializer.deserialize(raw)).toEqual(raw)
    })
    it('rejects a node id used twice, or equal to a Placement id', () => {
      const dup = [...componentResource('a', ports).component.portNodes, { id: 'in-node', portId: 'in', position: null }]
      expect(() => serializer.deserialize(withLinks([], { portNodes: dup }))).toThrow(PersistenceError)
      const clash = [...componentResource('a', ports).component.portNodes, { id: 'p', portId: 'in', position: null }]
      expect(() => serializer.deserialize(withLinks([], { portNodes: clash }))).toThrow(PersistenceError)
    })
  })
  it('rejects a component Resource that names a missing environment variable', () => {
    expect(() => serializer.deserialize(valid(diagram('r'), [componentResource('a', { environmentVariableIds: ['ghost'] })]))).toThrow(PersistenceError)
  })

  it('keeps the local variables of component Resources', () => {
    const raw = valid(diagram('r'), [
      componentResource('a', { localVariables: [{ id: 'l1', name: 'counter' }], portNodes: [{ id: 'n1', portId: 'l1', position: null }] }),
    ])
    expect(serializer.deserialize(raw)).toEqual(raw)
  })
  it('accepts Links into and out of a local variable port node', () => {
    const into = { id: 'l1', name: '', sourceId: 'p', targetId: 'n1', sourcePortId: 'right', targetPortId: 'left' }
    const out = { id: 'l2', name: '', sourceId: 'n1', targetId: 'p', sourcePortId: 'right', targetPortId: 'left' }
    const raw = valid(diagram('r'), [
      componentResource('a', { localVariables: [{ id: 'v1', name: 'counter' }], portNodes: [{ id: 'n1', portId: 'v1', position: null }] }, diagram('a-d', [placement('p', 'b')], [into, out])),
      componentResource('b'),
    ])
    expect(serializer.deserialize(raw)).toEqual(raw)
  })
  it('keeps a local variable with no node', () => {
    const raw = valid(diagram('r'), [componentResource('a', { localVariables: [{ id: 'l1', name: 'counter' }] })])
    expect(serializer.deserialize(raw)).toEqual(raw)
  })
  it.each([[1], [2], [3], [4], [5], [6], [7], [8], [9], [10], [11], [12], [19], [undefined], ['13']])('rejects schemaVersion %s', (schemaVersion) => {
    expect(() => serializer.deserialize({ ...valid(), schemaVersion })).toThrow(PersistenceError)
  })

  it.each([
    ['null', null],
    ['array', []],
    ['missing diagrams', { schemaVersion: 17 }],
    ['missing portNodes', valid(diagram('r'), [componentResource('c', { portNodes: undefined })])],
    ['missing exceptionIds', valid(diagram('r'), [componentResource('c', { exceptionIds: undefined })])],
    ['missing environmentVariableIds', valid(diagram('r'), [componentResource('c', { environmentVariableIds: undefined })])],
    ['missing localVariables', valid(diagram('r'), [componentResource('c', { localVariables: undefined })])],
    ['non-array placements', valid({ ...diagram('r'), placements: {} } as never)],
    ['missing notes', valid(diagram('r'), [componentResource('c', { notes: undefined })])],
    ['non-array inputs', valid(diagram('r'), [componentResource('c', { inputs: 'x' })])],
    ['non-finite position', valid(diagram('r', [{ ...placement('p', 'c'), position: { x: Infinity, y: 0 } }]), [componentResource('c')])],
    ['non-numeric size', valid(diagram('r', [{ ...placement('p', 'c'), size: { width: '9', height: 1 } }]), [componentResource('c')])],
    ['malformed child diagram', valid(diagram('r'), [componentResource('c', { diagram: 5 })])],
    ['component kind without a component', valid(diagram('r'), [{ ...componentResource('c'), component: null }])],
    ['non-component kind with a component', valid(diagram('r'), [{ ...componentResource('c'), kind: 'database' }])],
  ])('rejects malformed shape: %s', (_name, raw) => {
    expect(() => serializer.deserialize(raw)).toThrow(PersistenceError)
  })

  describe('rejections name the offending id', () => {
    const rejection = (raw: unknown): string => {
      try {
        serializer.deserialize(raw)
      } catch (e) {
        expect(e).toBeInstanceOf(PersistenceError)
        return (e as PersistenceError).message
      }
      throw new Error('expected deserialize to throw')
    }

    it('names the Placement of an unknown resourceId, in the root and in a child Diagram', () => {
      expect(rejection(valid(diagram('r', [placement('bad-p', 'ghost')])))).toContain('bad-p')
      const host = componentResource('h', {}, diagram('h-d', [placement('inner-p', 'ghost')]))
      expect(rejection(valid(diagram('r'), [host]))).toContain('inner-p')
    })

    it('names the Link whose endpoint is missing from its diagram', () => {
      const link = { id: 'bad-l', name: '', sourceId: 'p1', targetId: 'ghost', sourcePortId: 'o', targetPortId: 'i' }
      const a = componentResource('a', { outputs: [port('o')] })
      expect(rejection(valid(diagram('r', [placement('p1', 'a')], [link]), [a]))).toContain('bad-l')
    })

    it('names the Link whose port is not on the referenced Resource or is on the wrong side', () => {
      const a = componentResource('a', { outputs: [port('o')] })
      const b = componentResource('b', { inputs: [port('i')] })
      const link = { id: 'bad-l', name: '', sourceId: 'p1', targetId: 'p2', sourcePortId: 'o', targetPortId: 'i' }
      const ps = [placement('p1', 'a'), placement('p2', 'b')]
      expect(() => serializer.deserialize(valid(diagram('r', ps, [link]), [a, b]))).not.toThrow()
      for (const bad of [{ targetPortId: 'o' }, { sourcePortId: 'i' }, { targetPortId: 'ghost' }]) {
        expect(rejection(valid(diagram('r', ps, [{ ...link, ...bad }]), [a, b]))).toContain('bad-l')
      }
    })

    it('names a component Resource on a Diagram cycle: self-nesting and indirect', () => {
      const self = componentResource('self', {}, diagram('self-d', [placement('p', 'self')]))
      expect(rejection(valid(diagram('r', [placement('root-p', 'self')]), [self]))).toContain('self')

      const a = componentResource('a', {}, diagram('a-d', [placement('pb', 'b')]))
      const b = componentResource('b', {}, diagram('b-d', [placement('pa', 'a')]))
      expect(rejection(valid(diagram('r'), [a, b]))).toMatch(/Component (a|b) /)
    })

    it('rejects a cycle among unplaced Resources', () => {
      const a = componentResource('a', {}, diagram('a-d', [placement('pb', 'b')]))
      const b = componentResource('b', {}, diagram('b-d', [placement('pa', 'a')]))
      expect(() => serializer.deserialize(valid(diagram('r'), [a, b]))).toThrow(PersistenceError)
    })

    it('accepts a diamond, which is shared but not cyclic', () => {
      const leaf = componentResource('leaf')
      const left = componentResource('left', {}, diagram('left-d', [placement('l', 'leaf')]))
      const right = componentResource('right', {}, diagram('right-d', [placement('r', 'leaf')]))
      const root = diagram('r', [placement('pl', 'left'), placement('pr', 'right')])
      expect(() => serializer.deserialize(valid(root, [leaf, left, right]))).not.toThrow()
    })
  })

  describe('resources and placements', () => {
    const types = [{ id: 't1', name: 'string' }]
    const resources = [
      { id: 'r1', kind: 'database', name: 'Orders', typeId: null, component: null },
      { id: 'r2', kind: 'artifact', name: 'Invoice', typeId: 't1', component: null },
    ]
    const withResources = (root: unknown, overrides: Record<string, unknown> = {}) => ({ ...valid(), types, resources, diagrams: [{ name: 'Diagram 1', diagram: root }], ...overrides })

    it('round-trips a repository remote and rejects a remote on another kind', () => {
      const repo = { id: 'r3', kind: 'repository', name: 'Code', typeId: null, remote: 'https://example.com/a.git', component: null }
      const raw = withResources(diagram('r'), { resources: [repo] })
      expect(serializer.deserialize(JSON.parse(JSON.stringify(raw)))).toEqual(raw)
      const bad = withResources(diagram('r'), { resources: [{ ...repo, kind: 'database' }] })
      expect(() => serializer.deserialize(bad)).toThrow(PersistenceError)
    })
    it('round-trips an artifact format and rejects a format on another kind', () => {
      const artifact = { ...resources[1], format: 'PDF' }
      const raw = withResources(diagram('r'), { resources: [artifact] })
      expect(serializer.deserialize(JSON.parse(JSON.stringify(raw)))).toEqual(raw)
      const bad = withResources(diagram('r'), { resources: [{ ...resources[0], format: 'PDF' }] })
      expect(() => serializer.deserialize(bad)).toThrow(PersistenceError)
    })
    it('round-trips note, example, preview flag and import source, and rejects them on the wrong kind or type', () => {
      const artifact = { ...resources[1], note: 'n', example: 'a.pdf' }
      const config = { ...configResource('r4'), showPreview: true }
      const comp = { ...componentResource('c'), importedFrom: 'lib.json' }
      const raw = withResources(diagram('r'), { resources: [{ ...resources[0], note: 'x' }, artifact, config, comp] })
      expect(serializer.deserialize(JSON.parse(JSON.stringify(raw)))).toEqual(raw)
      for (const bad of [{ ...resources[0], example: 'x' }, { ...resources[0], showPreview: true }, { ...resources[0], importedFrom: 'x' }, { ...config, showPreview: 'yes' }, { ...resources[0], note: 1 }]) {
        expect(() => serializer.deserialize(withResources(diagram('r'), { resources: [bad] }))).toThrow(PersistenceError)
      }
    })
    it('loads an older snapshot lacking note, example, preview flag and import source with their defaults', () => {
      const old = withResources(diagram('r'), { resources: [resources[0], resources[1], configResource('r4'), componentResource('c')] })
      let n = 0
      const ws = Workspace.restore(serializer.deserialize(JSON.parse(JSON.stringify(old))), { next: () => `g${n++}` })
      const [db, artifact, config, comp] = ws.resources.all
      expect([db.note, artifact.example, config.showPreview, comp.importedFrom]).toEqual(['', '', false, null])
    })
    it('round-trips directory path and members, library members, and loads older snapshots without them', () => {
      const dir = { id: 'd1', kind: 'directory', name: 'src', typeId: null, path: '/src', members: ['r2', 'd2'], component: null }
      const dir2 = { id: 'd2', kind: 'directory', name: 'sub', typeId: null, component: null }
      const lib = { id: 'l', kind: 'library', name: 'Lib', typeId: null, members: ['c'], component: null }
      const raw = withResources(diagram('r'), { resources: [resources[1], dir, dir2, lib, componentResource('c')] })
      expect(serializer.deserialize(JSON.parse(JSON.stringify(raw)))).toEqual(raw)
      const old = withResources(diagram('r'), { resources: [dir2, { ...lib, members: undefined }] })
      let n = 0
      const ws = Workspace.restore(serializer.deserialize(JSON.parse(JSON.stringify(old))), { next: () => `g${n++}` })
      expect(ws.resources.all.map((r) => [r.path, r.members])).toEqual([['', []], [null, []]])
    })
    it('rejects members that are missing, of a disallowed kind, cyclic or on another kind, and a path on another kind', () => {
      const dir = { id: 'd1', kind: 'directory', name: '', typeId: null, component: null }
      const dir2 = { id: 'd2', kind: 'directory', name: '', typeId: null, component: null }
      const lib = { id: 'l', kind: 'library', name: '', typeId: null, component: null }
      const bads = [
        [{ ...dir, members: ['nope'] }],
        [{ ...dir, members: ['l'] }, lib],
        [{ ...lib, members: ['r2'] }, resources[1]],
        [{ ...dir, members: ['d2'] }, { ...dir2, members: ['d1'] }],
        [{ ...dir, members: ['d1'] }],
        [{ ...resources[0], members: [] }],
        [{ ...resources[0], path: 'x' }],
      ]
      for (const rs of bads) {
        expect(() => serializer.deserialize(withResources(diagram('r'), { resources: rs }))).toThrow(PersistenceError)
      }
    })
    it('round-trips configuration entries and rejects entries on another kind or with an unknown type', () => {
      const entry = { id: 'e1', key: 'PORT', typeIds: ['t1'], note: 'http' }
      const config = { id: 'r4', kind: 'configuration', name: 'App', typeId: null, format: '.env', entries: [entry], component: null }
      const raw = withResources(diagram('r'), { resources: [config] })
      expect(serializer.deserialize(JSON.parse(JSON.stringify(raw)))).toEqual(raw)
      expect(() => serializer.deserialize(withResources(diagram('r'), { resources: [{ ...resources[0], entries: [entry] }] }))).toThrow(PersistenceError)
      expect(() => serializer.deserialize(withResources(diagram('r'), { resources: [{ ...config, entries: [{ ...entry, typeIds: ['nope'] }] }] }))).toThrow(PersistenceError)
    })
    it('loads an older snapshot whose configuration entries still carry a value, and drops it', () => {
      const entry = { id: 'e1', key: 'PORT', typeIds: [], note: 'http' }
      const config = { id: 'r4', kind: 'configuration', name: 'App', typeId: null, format: '.env', entries: [entry], component: null }
      const old = withResources(diagram('r'), { resources: [{ ...config, entries: [{ ...entry, value: '80' }] }] })
      expect(serializer.deserialize(JSON.parse(JSON.stringify(old)))).toEqual(withResources(diagram('r'), { resources: [config] }))
    })
    it('round-trips resources, placements with a size, and a link between placements', () => {
      const out = componentResource('c', { outputs: [port('o')] })
      const link = { id: 'l', name: '', sourceId: 'pc', targetId: 'p1', sourcePortId: 'o', targetPortId: 'left' }
      const sized = { ...placement('p1', 'r1'), size: { width: 90, height: 40 } }
      const raw = withResources(diagram('r', [placement('pc', 'c'), sized, placement('p2', 'r2')], [link]), { resources: [...resources, out] })
      expect(serializer.deserialize(JSON.parse(JSON.stringify(raw)))).toEqual(raw)
    })

    it('accepts a link between two placements using side ids', () => {
      const link = { id: 'l', name: '', sourceId: 'p1', targetId: 'p2', sourcePortId: 'right', targetPortId: 'left' }
      expect(() => serializer.deserialize(withResources(diagram('r', [placement('p1', 'r1'), placement('p2', 'r2')], [link])))).not.toThrow()
    })

    it.each([
      ['an unknown resource kind', { resources: [{ ...resources[0], kind: 'queue' }] }],
      ['a typed resource without a type', { resources: [{ ...resources[1], typeId: null }] }],
      ['an untyped resource with a type', { resources: [{ ...resources[0], typeId: 't1' }] }],
      ['a typed resource naming an unknown type', { resources: [{ ...resources[1], typeId: 'ghost' }] }],
      ['non-array resources', { resources: {} }],
    ])('rejects %s', (_name, overrides) => {
      expect(() => serializer.deserialize(withResources(diagram('r'), overrides))).toThrow(PersistenceError)
    })

    it('rejects a link end in another diagram, or with a handle the placement lacks', () => {
      const inner = componentResource('c', {}, diagram('c-d', [placement('inner', 'r1')]))
      const outside = { id: 'l', name: '', sourceId: 'p1', targetId: 'inner', sourcePortId: 'right', targetPortId: 'left' }
      const raw = withResources(diagram('r', [placement('p1', 'r1')], [outside]), { resources: [...resources, inner] })
      expect(() => serializer.deserialize(raw)).toThrow(PersistenceError)

      const base = { id: 'l', name: '', sourceId: 'p1', targetId: 'p2', sourcePortId: 'right', targetPortId: 'left' }
      for (const bad of [{ sourcePortId: 'read' }, { targetPortId: 'write' }, { targetPortId: 'middle' }]) {
        const ps = [placement('p1', 'r1'), placement('p2', 'r2')]
        // Both placements are four-sided; the retired database ids and unknown ids are not handles.
        expect(() => serializer.deserialize(withResources(diagram('r', ps, [{ ...base, ...bad }])))).toThrow(PersistenceError)
      }
    })

    it('rejects duplicate resource ids and duplicate placement ids', () => {
      expect(() => serializer.deserialize(withResources(diagram('r'), { resources: [resources[0], resources[0]] }))).toThrow(PersistenceError)
      expect(() => serializer.deserialize(withResources(diagram('r', [placement('p', 'r1'), placement('p', 'r2')])))).toThrow(PersistenceError)
    })

    it('rejects a snapshot without a resources list or placements list', () => {
      expect(() => serializer.deserialize({ ...valid(), resources: undefined })).toThrow(PersistenceError)
      expect(() => serializer.deserialize(valid({ ...diagram('r'), placements: undefined } as never))).toThrow(PersistenceError)
    })
  })
})
