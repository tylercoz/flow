import { describe, expect, it } from 'vitest'
import { compileSource } from '../language/compileSource'
import { buildCatalog, filterCatalog, splitTypeText } from './catalogInfo'

const TEXT = `
type Email
type Role enum { admin, member }
type User struct { name: string, role: Role }
exception NotFound
exception Zeta
artifact Profile : User
component Auth {
  in who : Email
  out role : Role
  var current : User
  throws NotFound
  inside {
    self.who -> self.role
  }
}
component Other
diagram Main {
  use Profile
  use Auth
}`

const catalog = () => {
  const { workspace } = compileSource(TEXT)
  if (!workspace) throw new Error('did not compile')
  return buildCatalog(workspace)
}
const type = (name: string) => {
  const t = catalog().types.find((x) => x.name === name)
  if (!t) throw new Error(`no type ${name}`)
  return t
}

describe('buildCatalog', () => {
  it('lists a primitive with its kind and no shape', () => {
    expect(type('Email')).toMatchObject({ kind: 'primitive', shape: [], usedBy: ['input who of Auth'] })
  })
  it('lists the values of an enum and where it is used', () => {
    expect(type('Role')).toMatchObject({
      kind: 'enum',
      shape: ['admin', 'member'],
      usedBy: ['field role of User', 'output role of Auth'],
    })
  })
  it('lists each field of a struct with its type name and where it is used', () => {
    expect(type('User')).toMatchObject({
      kind: 'struct',
      shape: ['name : string', 'role : Role'],
      usedBy: ['artifact Profile', 'variable current of Auth'],
    })
  })
  it('sorts types and exceptions by name', () => {
    const c = catalog()
    const names = c.types.map((t) => t.name)
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
    expect(c.exceptions.map((x) => x.name)).toEqual(['NotFound', 'Zeta'])
  })
  it('reads none for an exception without a note, and names the components that throw it', () => {
    const c = catalog()
    expect(c.exceptions[0]).toEqual({ name: 'NotFound', note: 'none', thrownBy: ['Auth'] })
    expect(c.exceptions[1]).toEqual({ name: 'Zeta', note: 'none', thrownBy: [] })
  })
  it('shows the note of an exception that has one', () => {
    const { workspace } = compileSource(TEXT)
    const x = workspace?.exceptions.find((e) => e.name === 'NotFound')
    if (!workspace || !x) throw new Error('did not compile')
    // The note is set on the model directly, so this test does not depend on the grammar.
    ;(x as { note?: string }).note = 'No such row'
    expect(buildCatalog(workspace).exceptions[0]?.note).toBe('No such row')
  })
})

describe('filterCatalog', () => {
  it('keeps everything for an empty query', () => {
    expect(filterCatalog(catalog(), '  ')).toEqual(catalog())
  })
  it('matches a name, a value, a field or a user, ignoring case', () => {
    expect(filterCatalog(catalog(), 'ADMIN').types.map((t) => t.name)).toEqual(['Role'])
    expect(filterCatalog(catalog(), 'auth').exceptions.map((x) => x.name)).toEqual(['NotFound'])
    expect(filterCatalog(catalog(), 'zeta').types).toEqual([])
  })
})

describe('splitTypeText', () => {
  const known = new Set(['User', 'Role'])
  it('links each known type in a field line, leaving the field name and unknown names plain', () => {
    expect(splitTypeText('Role : User | Gone', known)).toEqual([{ text: 'Role : ' }, { text: 'User', name: 'User' }, { text: ' | ' }, { text: 'Gone' }])
  })
  it('links the type named in a field Used-by line', () => {
    expect(splitTypeText('field role of User', known)).toEqual([{ text: 'field role of ' }, { text: 'User', name: 'User' }])
  })
  it('leaves other lines plain', () => {
    expect(splitTypeText('output who of User', known)).toEqual([{ text: 'output who of User' }])
  })
})