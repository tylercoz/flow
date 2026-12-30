import { describe, expect, it } from 'vitest'
import { printFactList } from '../printer/printFactList'
import { compileCode } from './compileCode'

// Round trip: compile, print, compile again. The printer (src/printer, header notes 7-10) still prints the old grammar,
// so only a list without the extended slots can pass today. The follow-up item must make the printer write:
//  - `for "Trait"` on an impl, and name the impl by its target (the printer already prints node.name)
//  - `variant NAME { field x : "T" }` instead of `variant NAME : "x : T"`
//  - `const|static|type NAME : "T" [line N]` with the form and line
//  - `signature NAME (params) -> "T"` lines in a trait, `count N` on a link, `problem "msg" [at "f" [: N]]` lines
//  - the keywords `static`, `type`, `signature`, `problem`, `for`, `count`, `line` in its quoting list
// Then add a list that uses all of them to SAMPLE below.
const SAMPLE = `crate c edition "2021" lang rust file "src/lib.rs" lines 1-90 {
  module g pub file "src/g.rs" lines 1-80 doc "The \\"graph\\"" {
    struct G pub lines 5-9 { field nodes : "Vec<Node>" }
    enum E lines 10-12 { variant A variant B }
    impl "G" lines 11-40 {
      method add pub(crate) lines 13-20 panics self "&mut self" (n : "Node") -> "NodeId" attr "inline"
    }
    function build pub async lines 42-55 (src : "&str") -> "G"
    function t lines 60-70 test ()
    module empty lines 80-80 {}
  }
}
external serde
link "c::g" -> "serde" imports proven at "src/g.rs":1
link "c::g::build" -> "c::g::<G>::add" calls approximate at "src/g.rs":48
`

describe('print then compile', () => {
  it('gives back the same fact list', () => {
    const first = compileCode([{ name: 'a.flow', text: SAMPLE }])
    expect(first.diagnostics).toEqual([])
    const second = compileCode([{ name: 'a.flow', text: printFactList(first.factList) }])
    expect(second.diagnostics).toEqual([])
    expect(second.factList).toEqual(first.factList)
  })
})
