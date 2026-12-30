# Code DSL guide

The code DSL is the text form of a Rust fact list. A parser writes it (the Rust reader and printer); you may also edit it by hand. Grammar and reasons: `code-dsl-design.md`. Kinds and facts: `code-model.md`. This is not the old Flow DSL (`flow-dsl-guide.md`).

Every example below is compiled by `compileCode` and printed back by `printFactList` in `src/codelang/codeGuide.test.ts`.

## Nodes

A node is `kind name facts { children }`. Facts come in any order. Type text is always a string. Kinds: `crate`, `module`, `struct`, `enum`, `trait`, `impl`, `function`, `method`.

```flow-code
crate app edition "2021" lang rust file "src/lib.rs" lines 1-40 {
  module graph pub file "src/graph.rs" lines 1-30 doc "The graph store" {
    struct Graph pub lines 3-6 { field nodes : "Vec<Node>" }
    enum Kind lines 7-9 { variant Leaf variant Branch { field 0 : "u8" } }
    trait Show lines 10-12 { signature show (f : "&mut Formatter") -> "Result" }
    impl "Graph" for "Show" lines 13-16 {
      method show lines 14-15 self "&self" -> "String"
    }
    function build pub async lines 17-20 (src : "&str") -> "Graph"
    function t_build lines 21-25 test ()
  }
}
```

Visibility is `pub`, `pub(crate)`, `pub(super)`, or nothing (private). Other facts: `unsafe`, `test`, `panics`, `doc "text"`, `attr "text"`, `self "&mut self"`.

## Module constants

`const`, `static` and `type` are facts on their module, not nodes. Inside a `trait` or `impl` they are its associated consts and types. `foreign NAME (params) -> "type"` lists a fn of an `extern` block on the module.

```flow-code
crate c lang rust {
  module m lines 1-9 {
    const MAX : "u32" line 3
    static COUNT : "usize"
    type Id : "u64" line 7
    foreign c_ext (x : "i32") -> "i32"
  }
}
```

## Externals, links and problems

An id comes from the nesting and is only written in `link`. Link kinds: `imports`, `uses`, `implements`, `calls`, `returns-error`. Certainty is `proven` or `approximate`.

```flow-code
crate c lang rust {
  module a lines 1-5 {
    function f lines 2-3 ()
    function g lines 4-5 ()
  }
}
external serde
link "c::a" -> "serde" imports proven at "src/a.rs":1
link "c::a::f" -> "c::a::g" calls approximate at "src/a.rs":2 count 3
problem "bad token" at "src/a.rs" : 12
```