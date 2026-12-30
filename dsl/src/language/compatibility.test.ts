import { describe, expect, it } from 'vitest'
import { compileSource } from './compileSource'
// Texts written for earlier versions of the language. A grammar change must keep every one of them compiling, because
// people keep their projects as text; when the grammar changes, add a text that uses the old form and leave these alone.
const SAMPLES: Record<string, string> = {
  // The first version of the language.
  'v1: resources, links and a component with an inside block': `
    project "Login"
    user Customer
    database Users
    artifact Session : string format "JWT"
    component Auth "Authentication" {
      in credentials : string
      out token : string
      inside { box Check
        self.credentials -> Check
        Check -> self.token }
    }
    diagram Main { Customer -> Auth.credentials "submits"
      Auth.token -> Session
      Auth -> Users }`,
  'v1: types, catalogs, configuration entries and annotations': `
    type Role enum { admin, member }
    type Pt struct { x: number, y: number }
    exception Boom
    log audit
    env HOME
    configuration C format "ini" { entry "a.b" : string = "x" options ["x", "y"] section "s" note "n" defines HOME }
    component K { in a : Role? optional multiple validate "v" out b : Pt | string throws Boom logs audit env HOME config C var v : number format "f"
      todo "later" done }
    diagram Main { use K as K1
      use K as K2
      box b
      diamond d
      frame f "Group" contains b, d
      on K1 issue "open"
      K1.b -> K2.a }`,
  'v2: an exception with a note, and one named only by throws': `
    exception InvalidLogin note "Wrong user name or password"
    exception Plain
    component A { out o : string throws InvalidLogin, Plain, Implicit }
    diagram Main { use A }`,
  // `tests`, `e2e`, `file` and `test` became contextual words; they stay valid as names.
  'v3: test, tests, e2e and file used as names': `
    user test
    component tests { in file out e2e }
    user file "e2e"
    diagram e2e { test -> tests.file
      tests.e2e -> file }
    diagram file { use tests }
    user x
    diagram t { test -> x }`,
  'v1: comments and a triple-quoted note': `
    // a comment
    /* and a
       block comment */
    user Odd "Odd name" note """
      two
      lines
    """`,
}
describe('older texts still compile', () => {
  it.each(Object.entries(SAMPLES))('%s', (_, text) => {
    expect(compileSource(text).diagnostics).toEqual([])
  })
})
