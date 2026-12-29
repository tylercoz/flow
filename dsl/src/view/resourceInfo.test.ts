import { describe, expect, it } from 'vitest'
import type { ComponentDefinition } from '../domain/ComponentDefinition'
import type { PortRole } from '../domain/Port'
import type { Workspace } from '../domain/Workspace'
import { compileSource } from '../language/compileSource'
import { portInfo, resourceInfo, shapeInfo, type ResourceInfo } from './resourceInfo'

const TEXT = `
type Email
type Role enum { admin, member, viewer }
type Country enum { NL, US }
type Address struct { street: string, zip: number, country: Country }
exception InvalidLogin
log audit
env DATABASE_URL
env API_KEY
repository Source remote "https://example.com/repo.git"
artifact Invoice : string format "PDF" example "invoice-2024-001.pdf"
artifact Home : Address
artifact Level : Role
input-object Request : string example "{}"
input-object Plain : string
directory Output path "helix/" contains Invoice
library Core contains Auth
user Visitor
text Legend "Arrows show data flow"
database Users note "One row per account" todo "Add backups" done
database Empty
configuration Settings format "ini" preview {
  entry "db.host" : string = "localhost" section "db" note "Where the database runs"
  entry mode : string? = "fast" options ["fast", "safe"] defines API_KEY
}
configuration Bare
component Auth "Authentication" {
  in credentials : Email? optional validate "non-empty"
  in many : string multiple
  out token : string
  throws InvalidLogin
  logs audit
  env DATABASE_URL
  config Settings
  var attempts : number? format "int"
  assumption "Passwords are hashed"
  inside {
    box Check "Verify password"
    diamond Ok "Valid?"
    frame Group "Checks" contains Check, Ok
    self.credentials -> Check
    self.DATABASE_URL -> Check
    self.Settings.mode -> Check
    self.attempts -> Check
    Check -> self.attempts
    Check -> self.token
    Check -> self.InvalidLogin
    Check -> self.audit
  }
}
component Plain2
diagram Main {
  use Source
  use Invoice
  use Home
  use Level
  use Request
  use Plain
  use Output
  use Core
  use Visitor
  use Legend
  use Users
  use Empty
  use Settings
  use Bare
  use Auth
  use Plain2
  on Auth edge-case "Locked accounts get no token"
}
`

const compiled = (): Workspace => {
  const { workspace } = compileSource(TEXT)
  if (!workspace) throw new Error('the sample text must compile')
  return workspace
}
// The fields by label, so a test reads one by name.
const byLabel = (info: ResourceInfo): Record<string, string[]> => Object.fromEntries(info.fields.map((f) => [f.label, f.lines]))
function infoOf(name: string): Record<string, string[]> {
  const workspace = compiled()
  const resource = workspace.resources.all.find((r) => r.name === name || r.note === name)
  if (!resource) throw new Error(`no resource ${name}`)
  const placement = workspace.root.placements.find((p) => p.resourceId === resource.id)
  return byLabel(resourceInfo(resource, workspace, placement?.id))
}
const NONE = ['none']

describe('resourceInfo, one test per resource kind', () => {
  it('repository', () => {
    expect(infoOf('Source')).toEqual({
      Kind: ['Repository'],
      Name: ['Source'],
      Remote: ['https://example.com/repo.git'],
      Note: NONE,
      Placements: ['1 placement'],
      Annotations: NONE,
    })
  })

  it('artifact, with a primitive type', () => {
    expect(infoOf('Invoice')).toEqual({
      Kind: ['Artifact'],
      Name: ['Invoice'],
      'Data type': ['string'],
      'Data type kind': ['primitive'],
      Format: ['PDF'],
      Example: ['invoice-2024-001.pdf'],
      Note: NONE,
      Placements: ['1 placement'],
      Annotations: NONE,
    })
  })

  it('artifact, with a struct type in full and an enum inside it', () => {
    const info = infoOf('Home')
    expect(info['Data type']).toEqual(['Address'])
    expect(info['Data type kind']).toEqual(['struct'])
    expect(info['Struct fields']).toEqual(['street : string', 'zip : number', 'country : Country'])
    expect(info.Format).toEqual(NONE)
    expect(info.Example).toEqual(NONE)
  })

  it('artifact, with an enum type in full', () => {
    const info = infoOf('Level')
    expect(info['Data type kind']).toEqual(['enum'])
    expect(info['Enum values']).toEqual(['admin', 'member', 'viewer'])
  })

  it('input object', () => {
    expect(infoOf('Request')).toEqual({
      Kind: ['Input object'],
      Name: ['Request'],
      'Data type': ['string'],
      'Data type kind': ['primitive'],
      Example: ['{}'],
      Note: NONE,
      Placements: ['1 placement'],
      Annotations: NONE,
    })
  })

  it('directory', () => {
    expect(infoOf('Output')).toEqual({
      Kind: ['Directory'],
      Name: ['Output'],
      Path: ['helix/'],
      Members: ['Invoice (artifact)'],
      Note: NONE,
      Placements: ['1 placement'],
      Annotations: NONE,
    })
  })

  it('library', () => {
    expect(infoOf('Core')).toEqual({
      Kind: ['Library'],
      Name: ['Core'],
      Members: ['Authentication (component)'],
      Note: NONE,
      Placements: ['1 placement'],
      Annotations: NONE,
    })
  })

  it('user', () => {
    expect(infoOf('Visitor')).toEqual({ Kind: ['User'], Name: ['Visitor'], Note: NONE, Placements: ['1 placement'], Annotations: NONE })
  })

  it('text', () => {
    expect(Object.keys(infoOf('Arrows show data flow'))).toEqual(['Kind', 'Name', 'Note', 'Placements', 'Annotations'])
  })

  it('database, with a note and an annotation, and with neither', () => {
    const info = infoOf('Users')
    expect(info.Note).toEqual(['One row per account'])
    expect(info.Annotations).toEqual(['todo (done): Add backups'])
    expect(infoOf('Empty')).toMatchObject({ Kind: ['Database'], Note: NONE, Annotations: NONE })
  })

  it('configuration, every entry attribute', () => {
    const info = infoOf('Settings')
    expect(Object.keys(info)).toEqual(['Kind', 'Name', 'Format', 'Preview', 'Entry db.host', 'Entry mode', 'Note', 'Placements', 'Annotations'])
    expect(info.Format).toEqual(['ini'])
    expect(info.Preview).toEqual(['Shown on the node'])
    expect(info['Entry db.host']).toEqual([
      'Key: db.host',
      'Type: string',
      'Nullable: no',
      'Default: "localhost"',
      'Options: none',
      'Section: db',
      'Note: Where the database runs',
      'Defines environment variable: none',
    ])
    expect(info['Entry mode']).toEqual([
      'Key: mode',
      'Type: string',
      'Nullable: yes',
      'Default: "fast"',
      'Options: fast, safe',
      'Section: none',
      'Note: none',
      'Defines environment variable: API_KEY',
    ])
  })

  it('configuration with no entries', () => {
    expect(infoOf('Bare')).toMatchObject({ Format: NONE, Preview: ['Hidden'], Entries: NONE })
  })

  it('component, everything it defines, and the annotations on the resource and on its placement', () => {
    const info = infoOf('Authentication')
    expect(Object.keys(info).filter((l) => !l.startsWith('Input ') && !l.startsWith('Output '))).toEqual(['Kind', 'Name', 'Imported from', 'Exceptions', 'Log channels', 'Environment variables', 'Configurations', 'Local variable attempts', 'Definition notes', 'Note', 'Placements', 'Annotations'])
    expect(Object.keys(info).filter((l) => l.startsWith('Input '))).toHaveLength(2)
    expect(info['Imported from']).toEqual(NONE)
    expect(info['Input credentials? : Email?']).toEqual(['Type: Email', 'Nullable: yes', 'Optional: yes', 'Multiple: no', 'Validation: non-empty'])
    expect(info['Output token : string']).toEqual(['Type: string', 'Nullable: no', 'Optional: no', 'Multiple: no', 'Validation: none'])
    expect(info.Exceptions).toEqual(['InvalidLogin'])
    expect(info['Log channels']).toEqual(['audit'])
    expect(info['Environment variables']).toEqual(['DATABASE_URL'])
    expect(info.Configurations).toEqual(['Settings'])
    expect(info['Local variable attempts']).toEqual(['Type: number', 'Nullable: yes', 'Format: int'])
    expect(info.Placements).toEqual(['1 placement'])
    expect(info.Annotations).toEqual(['assumption (open): Passwords are hashed', 'edge-case (open): Locked accounts get no token'])
  })

  it('component with nothing defined lists each empty part as none', () => {
    const info = infoOf('Plain2')
    expect(info.Inputs).toEqual(NONE)
    expect(info.Outputs).toEqual(NONE)
    expect(info.Exceptions).toEqual(NONE)
    expect(info['Log channels']).toEqual(NONE)
    expect(info['Environment variables']).toEqual(NONE)
    expect(info.Configurations).toEqual(NONE)
    expect(info['Local variables']).toEqual(NONE)
    expect(info['Definition notes']).toEqual(NONE)
  })
})

describe('shapeInfo, one test per shape kind', () => {
  const inside = () => {
    const workspace = compiled()
    const auth = workspace.resources.all.find((r) => r.name === 'Authentication')!
    return { workspace, diagram: auth.definition!.diagram }
  }
  const shapeOf = (kind: string) => {
    const { workspace, diagram } = inside()
    const shape = diagram.shapes.find((s) => s.kind === kind)!
    return byLabel(shapeInfo(shape, diagram, workspace))
  }
  it('box', () => {
    expect(shapeOf('box')).toEqual({ Kind: ['Box'], Name: ['Verify password'], Annotations: NONE })
  })
  it('diamond', () => {
    expect(shapeOf('diamond')).toEqual({ Kind: ['Diamond'], Name: ['Valid?'], Annotations: NONE })
  })
  it('frame', () => {
    expect(shapeOf('frame')).toEqual({ Kind: ['Frame'], Name: ['Checks'], Contains: ['Verify password', 'Valid?'], Annotations: NONE })
  })
})

describe('portInfo, one test per port role', () => {
  const portOf = (role: PortRole, name?: string): ResourceInfo => {
    const workspace = compiled()
    const def: ComponentDefinition = workspace.resources.all.find((r) => r.name === 'Authentication')!.definition!
    const nodes = def.portPlacements.filter((n) => def.portRole(n.id) === role)
    const infos = nodes.map((n) => portInfo(def, n.id, workspace)!)
    const found = name ? infos.find((i) => i.title === name) : infos[0]
    if (!found) throw new Error(`no ${role} port node ${name ?? ''}`)
    return found
  }
  it('input', () => {
    expect(byLabel(portOf('input', 'credentials'))).toEqual({
      Role: ['Input port'],
      Name: ['credentials'],
      Attributes: ['Type: Email', 'Nullable: yes', 'Optional: yes', 'Multiple: no', 'Validation: non-empty'],
    })
  })
  it('output', () => {
    expect(byLabel(portOf('output'))).toEqual({
      Role: ['Output port'],
      Name: ['token'],
      Attributes: ['Type: string', 'Nullable: no', 'Optional: no', 'Multiple: no', 'Validation: none'],
    })
  })
  it('environment', () => {
    expect(byLabel(portOf('environment'))).toEqual({ Role: ['Environment'], Name: ['DATABASE_URL'] })
  })
  it('local', () => {
    expect(byLabel(portOf('local'))).toEqual({ Role: ['Local'], Name: ['attempts'], Attributes: ['Type: number', 'Nullable: yes', 'Format: int'] })
  })
  it('configuration', () => {
    expect(byLabel(portOf('configuration'))).toMatchObject({
      Role: ['Configuration'],
      Name: ['mode'],
      Attributes: expect.arrayContaining(['Options: fast, safe', 'Defines environment variable: API_KEY']),
    })
  })
  it('exception', () => {
    expect(byLabel(portOf('exception'))).toEqual({ Role: ['Exception port'], Name: ['InvalidLogin'] })
  })
  it('log', () => {
    expect(byLabel(portOf('log'))).toEqual({ Role: ['Log port'], Name: ['audit'] })
  })
})
