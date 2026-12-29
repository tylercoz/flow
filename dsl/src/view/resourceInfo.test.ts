import { describe, expect, it } from 'vitest'
import { compileSource } from '../language/compileSource'
import { resourceInfo } from './resourceInfo'

const TEXT = `
type Email
exception InvalidLogin
log audit
env DATABASE_URL
repository Source remote "https://example.com/repo.git"
artifact Invoice : string format "PDF" example "invoice-2024-001.pdf"
directory Output path "helix/" contains Invoice
database Users note "One row per account" todo "Add backups" done
configuration Settings format "ini" preview {
  entry "db.host" : string = "localhost" section "db" note "Where the database runs"
}
component Auth "Authentication" {
  in credentials : Email? optional validate "non-empty"
  out token : string
  throws InvalidLogin
  logs audit
  env DATABASE_URL
  config Settings
  var attempts : number format "int"
  assumption "Passwords are hashed"
}
diagram Main {
  use Source
  use Invoice
  use Output
  use Users
  use Settings
  use Auth
  on Auth edge-case "Locked accounts get no token"
}
`

// The fields by label, so a test reads one by name.
function infoOf(name: string): Record<string, string[]> {
  const { workspace } = compileSource(TEXT)
  if (!workspace) throw new Error('the sample text must compile')
  const resource = workspace.resources.all.find((r) => r.name === name)
  if (!resource) throw new Error(`no resource ${name}`)
  const placement = workspace.root.placements.find((p) => p.resourceId === resource.id)
  return Object.fromEntries(resourceInfo(resource, workspace, placement?.id).fields.map((f) => [f.label, f.lines]))
}

describe('resourceInfo', () => {
  it('lists a repository by its remote and leaves out what it does not have', () => {
    const info = infoOf('Source')
    expect(info.Kind).toEqual(['Repository'])
    expect(info.Remote).toEqual(['https://example.com/repo.git'])
    expect(info.Format).toBeUndefined()
    expect(info.Path).toBeUndefined()
    expect(info.Annotations).toBeUndefined()
  })

  it('lists an artifact with its type, format and example', () => {
    const info = infoOf('Invoice')
    expect(info['Data type']).toEqual(['string'])
    expect(info.Format).toEqual(['PDF'])
    expect(info.Example).toEqual(['invoice-2024-001.pdf'])
  })

  it('lists a directory with its path and members', () => {
    const info = infoOf('Output')
    expect(info.Path).toEqual(['helix/'])
    expect(info.Members).toEqual(['Invoice'])
  })

  it('lists a note and an annotation with its status', () => {
    const info = infoOf('Users')
    expect(info.Note).toEqual(['One row per account'])
    expect(info.Annotations).toEqual(['todo (done): Add backups'])
  })

  it('lists configuration entries in full', () => {
    const info = infoOf('Settings')
    expect(info.Preview).toEqual(['Shown on the node'])
    expect(info.Entries).toEqual(['db.host : string = "localhost" (section db) - Where the database runs'])
  })

  it('lists everything a component defines, and the annotations on the resource and on its placement', () => {
    const info = infoOf('Authentication')
    expect(info.Inputs).toEqual(['credentials? : Email? (non-empty)'])
    expect(info.Outputs).toEqual(['token : string'])
    expect(info.Exceptions).toEqual(['InvalidLogin'])
    expect(info['Log channels']).toEqual(['audit'])
    expect(info['Environment variables']).toEqual(['DATABASE_URL'])
    expect(info.Configurations).toEqual(['Settings'])
    expect(info['Local variables']).toEqual(['attempts : number (format int)'])
    expect(info.Placements).toEqual(['1 placement'])
    expect(info.Annotations).toEqual(['assumption (open): Passwords are hashed', 'edge-case (open): Locked accounts get no token'])
  })
})
