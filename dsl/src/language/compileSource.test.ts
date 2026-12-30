import { describe, expect, it } from 'vitest'
import type { Workspace } from '../domain/Workspace'
import { compileSource } from './compileSource'
const LOGIN = `
project "Login"
type Role enum { admin, member }
user Customer
database Users note "One row per account"
artifact Session : string format "JWT" example "abc"
configuration AuthSettings format "ini" {
  entry "db.host" : string = "localhost" section "db"
}
component Auth "Authentication" {
  in  credentials : string | Role? validate "non-empty"
  out token : string
  throws InvalidLogin
  logs audit
  config AuthSettings
  assumption "Passwords are hashed upstream"
  inside {
    box Check "Verify password"
    self.credentials -> Check
    Check -> self.token "ok"
    Check -> self.InvalidLogin "bad password"
    self.AuthSettings.db.host -> Check
  }
}
diagram Main {
  Customer -> Auth.credentials "submits"
  Auth.token -> Session
  Auth -> Users
}
`
const messages = (text: string) => compileSource(text).diagnostics.map((d) => d.message)
function compile(text: string): Workspace {
  const { workspace, diagnostics } = compileSource(text)
  expect(diagnostics).toEqual([])
  return workspace!
}
describe('compileSource: port validation', () => {
  const ports = (text: string) => compile(text).resources.all.find((r) => r.name === 'A')!.definition!
  it('keeps the validate rule on an input and an output', () => {
    const def = ports('component A { in x : string validate "non-empty" out y : string validate "positive" }')
    expect(def.inputs[0].validation).toBe('non-empty')
    expect(def.outputs[0].validation).toBe('positive')
  })
  it('keeps the rule beside optional and multiple, and omits it when absent', () => {
    const def = ports('component A { in x : string optional multiple validate "v" in z : string out y }')
    expect(def.inputs[0]).toMatchObject({ optional: true, multiple: true, validation: 'v' })
    expect('validation' in def.inputs[1]).toBe(false)
    expect('validation' in def.outputs[0]).toBe(false)
  })
})
describe('compileSource: a full program', () => {
  const ws = compile(LOGIN)
  const auth = ws.resources.all.find((r) => r.name === 'Authentication')!
  it('sets the project, the root diagram name and the declared resources', () => {
    expect(ws.project.name).toBe('Login')
    expect(ws.diagrams.map((d) => d.name)).toEqual(['Main'])
    expect(ws.resources.all.map((r) => `${r.kind}:${r.name}`)).toEqual(['user:Customer', 'database:Users', 'artifact:Session', 'configuration:AuthSettings', 'component:Authentication'])
  })
  it('sets resource fields and notes', () => {
    const session = ws.resources.all.find((r) => r.name === 'Session')!
    expect([session.format, session.example, session.typeId]).toEqual(['JWT', 'abc', ws.types.find((t) => t.name === 'string')!.id])
    expect(ws.resources.all.find((r) => r.name === 'Users')!.note).toBe('One row per account')
  })
  it('declares the enum type and auto-declares nothing else for built-ins', () => {
    expect(ws.types.map((t) => t.name)).toEqual(['number', 'string', 'boolean', 'Role'])
    expect(ws.types.find((t) => t.name === 'Role')).toMatchObject({ kind: 'enum', values: ['admin', 'member'] })
  })
  it('builds the component with ports, channels, a configuration and an annotation', () => {
    const def = auth.definition!
    expect(def.inputs.map((p) => p.name)).toEqual(['credentials'])
    expect(def.inputs[0]).toMatchObject({ typeIds: expect.any(Array), nullable: true })
    expect(def.inputs[0].typeIds).toHaveLength(2)
    expect(def.outputs.map((p) => p.name)).toEqual(['token'])
    expect(def.exceptionIds).toHaveLength(1)
    expect(def.logIds).toHaveLength(1)
    expect(def.configurationIds).toHaveLength(1)
    expect(ws.annotations).toMatchObject([{ kind: 'assumption', text: 'Passwords are hashed upstream', targetKind: 'resource', targetId: auth.id }])
  })
  it('links the root diagram through the component ports, with side handles for a bare end', () => {
    const links = ws.root.links
    expect(links.map((l) => l.name)).toEqual(['submits', '', ''])
    const [submits, token, users] = links
    expect(submits.targetPortId).toBe(auth.definition!.inputs[0].id)
    expect(submits.sourcePortId).toBe('right')
    expect(token.sourcePortId).toBe(auth.definition!.outputs[0].id)
    expect([users.sourcePortId, users.targetPortId]).toEqual(['right', 'left'])
  })
  it('shows inputs and outputs inside the component, and only linked handles besides', () => {
    const def = auth.definition!
    const roles = def.portPlacements.map((n) => def.portRole(n.id))
    expect(roles.sort()).toEqual(['configuration', 'exception', 'input', 'output'])
    expect(def.diagram.links).toHaveLength(4)
    expect(def.diagram.shapes.map((s) => s.name)).toEqual(['Verify password'])
  })
})
describe('compileSource: declarations', () => {
  it('uses the identifier as the name unless a label is given, including an empty label', () => {
    const ws = compile('user A\nuser B "Bee"\nartifact C "" : string')
    expect(ws.resources.all.map((r) => r.name)).toEqual(['A', 'Bee', ''])
  })
  it('creates an empty root diagram named Main when none is declared', () => {
    const ws = compile('user A')
    expect(ws.diagrams.map((d) => d.name)).toEqual(['Main'])
    expect(ws.root.placements).toHaveLength(0)
  })
  it('makes the first diagram the root and the rest top-level diagrams', () => {
    const ws = compile('user A\ndiagram One { A -> B }\ndiagram Two { use A }\nuser B')
    expect(ws.diagrams.map((d) => d.name)).toEqual(['One', 'Two'])
    expect(ws.root.placements).toHaveLength(2)
  })
  it('auto-declares types, exceptions, logs and env variables on use', () => {
    const ws = compile('component C { in x : Money throws Boom logs audit env HOME }')
    expect(ws.types.map((t) => t.name)).toContain('Money')
    expect([ws.exceptions.length, ws.logChannels.length, ws.environmentVariables.length]).toEqual([1, 1, 1])
  })
  it('sets directory and library members, repository remote, path and the preview flag', () => {
    const ws = compile('artifact F : string\ndirectory D path "helix/" contains F\ncomponent K\nlibrary L contains K\nrepository R remote "https://x.y"\nconfiguration C preview')
    const by = (n: string) => ws.resources.all.find((r) => r.name === n)!
    expect(by('D').members).toEqual([by('F').id])
    expect(by('D').path).toBe('helix/')
    expect(by('L').members).toEqual([by('K').id])
    expect(by('R').remote).toBe('https://x.y')
    expect(by('C').showPreview).toBe(true)
  })
  it('records config entry fields and links an entry to an env variable', () => {
    const ws = compile('configuration C format "ini" { entry mode : string = "a" options ["a", "b"] section "s" note "n" defines MODE }')
    const [entry] = ws.resources.all[0].entries!
    expect(entry).toMatchObject({ key: 'mode', default: 'a', options: ['a', 'b'], section: 's', note: 'n' })
    expect(entry.definesEnvVariableId).toBe(ws.environmentVariables[0].id)
  })
  it('records port flags, local variables and the struct type', () => {
    const ws = compile('type Pt struct { x: number, y: number }\ncomponent C { in a : Pt optional multiple\n var v : Pt? format "f" }')
    const def = ws.resources.all[0].definition!
    expect(def.inputs[0]).toMatchObject({ optional: true, multiple: true })
    expect(def.localVariables[0]).toMatchObject({ name: 'v', nullable: true, format: 'f' })
    expect(ws.types.find((t) => t.name === 'Pt')).toMatchObject({ kind: 'struct', fields: [{ name: 'x' }, { name: 'y' }] })
  })
})
describe('compileSource: diagrams', () => {
  it('places a resource once, and again under an alias', () => {
    const ws = compile('user A\nuser B\ndiagram M { use A\n use A as A2\n A -> B\n A2 -> B }')
    expect(ws.root.placements.map((p) => p.resourceId)).toHaveLength(3)
    expect(ws.root.links).toHaveLength(2)
  })
  it('keeps frame members and annotations on placements', () => {
    const ws = compile('user A\ndiagram M { box b\n frame f "Group" contains A, b\n on A todo "fix" }')
    const frame = ws.root.shapes.find((s) => s.kind === 'frame')!
    expect(frame.members).toHaveLength(2)
    expect(ws.annotations).toMatchObject([{ kind: 'todo', targetKind: 'placement', status: 'open' }])
  })
  it('lets a local variable both start and end links', () => {
    const ws = compile('component C { var v inside { box b\n b -> self.v\n self.v -> b } }')
    expect(ws.resources.all[0].definition!.diagram.links).toHaveLength(2)
  })
  it('nests components through their inside block', () => {
    const ws = compile('component Outer { inside { use Inner } }\ncomponent Inner\ndiagram M { use Outer }')
    expect(ws.resources.all[0].definition!.diagram.placements).toHaveLength(1)
  })
})
describe('compileSource: errors', () => {
  it('stops at syntax errors and reports only those', () => {
    expect(messages('user {\nuser A -> ')).toHaveLength(2)
  })
  it('reports unknown and duplicate names', () => {
    expect(messages('user A\nuser A')).toEqual(["'A' is already declared as a user"])
    expect(messages('user A\ndiagram M { Nope -> A }')[0]).toMatch(/Unknown name 'Nope'/)
  })
  it('reports a handle that does not exist or has the wrong direction', () => {
    const base = 'component C { in a out b }\nuser U\n'
    expect(messages(base + 'diagram M { C.zzz -> U }')).toEqual(["C has no output, exception or log 'zzz'"])
    expect(messages(base + 'diagram M { U -> C.b }')).toEqual(["C has no input 'b'"])
    expect(messages(base + 'diagram M { U.x -> C }')).toEqual(["'U' is a user and has no ports"])
  })
  it('allows an input and an output with the same name', () => {
    expect(messages('component C { in data out data }\nuser U\ndiagram M { U -> C.data\n C.data -> U }')).toEqual([])
  })
  it('rejects a duplicate name within one direction', () => {
    expect(messages('component C { in a in a }')).toEqual(["'a' is already used by a port or variable of C"])
  })
  it('reports self outside a component and on the wrong side', () => {
    expect(messages('user U\ndiagram M { self.x -> U }')).toEqual(["'self' only works inside a component's 'inside' block"])
    expect(messages('component C { in a inside { box b\n b -> self.a } }')[0]).toMatch(/only starts links/)
  })
  it('reports attributes a kind does not take and a missing type', () => {
    expect(messages('database D remote "x"')).toEqual(["A database has no 'remote'"])
    expect(messages('artifact A')[0]).toMatch(/needs a type/)
  })
  it('reports a self link, a reference cycle and a link to a text label from the domain', () => {
    expect(messages('user A\ndiagram M { A -> A }')).toEqual(['A node cannot be linked to itself.'])
    expect(messages('component A { inside { use B } }\ncomponent B { inside { use A } }')[0]).toMatch(/cannot contain itself/)
    expect(messages('text T\nuser U\ndiagram M { U -> T }')[0]).toMatch(/target port is not valid/)
  })
  it('reports configuration rules per entry', () => {
    expect(messages('configuration C { entry a = "x" options ["y"] }')).toEqual(['The default must be one of the options.'])
    expect(messages('configuration C format "env" { entry a section "s" }')).toEqual(['Sections need an ini or toml format.'])
  })
  it('reports a struct cycle and members the domain refuses', () => {
    expect(messages('type A struct { b: B }\ntype B struct { a: A }')[0]).toMatch(/cycle|itself/i)
    expect(messages('user U\nlibrary L contains U')[0]).toMatch(/cannot hold/)
  })
  it('reports frame problems', () => {
    expect(messages('user A\ndiagram M { frame f contains A\n frame g contains A }')).toEqual(["'A' is already in frame 'f'"])
    expect(messages('diagram M { frame f contains f }')).toEqual(['A frame cannot contain itself'])
    expect(messages('diagram M { frame f contains g\n frame g contains f }')[0]).toMatch(/inside itself/)
  })
  it('reports a configuration listing that is not a configuration', () => {
    expect(messages('user U\ncomponent C { config U }')).toEqual(["'U' is a user, not a configuration"])
  })
})

describe('compileSource: exception notes', () => {
  it('keeps the note, leaves it off an exception without one and survives a snapshot round trip', () => {
    const { workspace, diagnostics } = compileSource('exception Bad note "Wrong password"\nexception Plain\ncomponent C { throws Bad, Plain, Implicit }')
    expect(diagnostics).toEqual([])
    const byName = Object.fromEntries(workspace!.exceptions.map((e) => [e.name, e]))
    expect(byName.Bad.note).toBe('Wrong password')
    expect('note' in byName.Plain).toBe(false)
    expect('note' in byName.Implicit).toBe(false)
    expect(workspace!.toSnapshot().exceptions.find((e) => e.name === 'Bad')?.note).toBe('Wrong password')
    expect(workspace!.toSnapshot().exceptions.find((e) => e.name === 'Plain')).not.toHaveProperty('note')
  })
})
