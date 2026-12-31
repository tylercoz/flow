import { describe, expect, it } from 'vitest'
import { parseCrate } from './parseCrate'
import { nodeParser } from './testing/nodeParser'

async function read(files: Record<string, string>) {
  return parseCrate(new Map(Object.entries({ 'Cargo.toml': '[package]\nname = "c"\n', ...files })), await nodeParser)
}
const ids = (list: Awaited<ReturnType<typeof read>>) => list.nodes.map((n) => n.id)

describe('item-list macros inside impl and trait bodies', () => {
  it('reads fns out of cfg_*! { } in an impl, with their own line numbers', async () => {
    const list = await read({
      'src/lib.rs': 'struct L;\nimpl L {\n    cfg_net! {\n        /// Binds.\n        pub async fn bind() {}\n    }\n    fn plain() {}\n}\n',
    })
    expect(ids(list)).toEqual(['c', 'c::L', 'c::<L>', 'c::<L>::bind', 'c::<L>::plain'])
    const bind = list.nodes.find((n) => n.id === 'c::<L>::bind')
    expect(bind?.lines[0]).toBe(4)
    expect(bind?.doc).toBe('Binds.')
    expect(bind?.visibility).toBe('pub')
    expect(list.problems).toEqual([])
  })

  it('reads nested macros, trait signatures and assoc consts', async () => {
    const list = await read({
      'src/lib.rs': 'trait T {\n    cfg_a! { cfg_b! { fn deep(&self); } const N: u8; }\n}\nstruct S;\nimpl T for S { cfg_a! { fn deep(&self) {} } }\n',
    })
    expect(ids(list)).toContain('c::<S as T>::deep')
    const t = list.nodes.find((n) => n.id === 'c::T')
    expect(t?.data.signatures?.map((s) => s.name)).toEqual(['deep'])
    expect(t?.data.consts?.map((x) => x.name)).toEqual(['N'])
  })

  it('lists a macro in an impl that is not a list of items', async () => {
    const list = await read({ 'src/lib.rs': 'struct S;\nimpl S {\n    odd! { fn a => 1 }\n}\n' })
    expect(list.problems).toContainEqual({ file: 'src/lib.rs', line: 3, message: 'macro odd! in an impl or trait holds items but is not a list of Rust items; not read' })
  })
})

describe('nested items, macro_rules and messages', () => {
  it('counts items inside a fn body without making nodes', async () => {
    const list = await read({ 'src/lib.rs': 'fn f() {\n    fn inner() {}\n    struct A;\n    impl A { fn m(&self) {} }\n}\nfn g() {}\n' })
    expect(ids(list)).toEqual(['c', 'c::f', 'c::g'])
    expect(list.nodes.find((n) => n.id === 'c::f')?.data.nestedItems).toBe(4)
    expect(list.nodes.find((n) => n.id === 'c::g')?.data.nestedItems).toBeUndefined()
  })

  it('counts macro_rules! on the module', async () => {
    const list = await read({ 'src/lib.rs': 'mod m;\nfn f() {}\n', 'src/m.rs': 'macro_rules! a { () => {} }\nmacro_rules! b { () => {} }\n' })
    expect(list.nodes.find((n) => n.id === 'c::m')?.data.macroRules).toBe(2)
    expect(list.nodes.find((n) => n.id === 'c')?.data.macroRules).toBeUndefined()
  })

  it('says no Cargo.toml in a clear problem', async () => {
    const list = parseCrate(new Map([['src/lib.rs', 'fn f() {}\n']]), await nodeParser)
    expect(list.problems[0]).toEqual({ file: 'Cargo.toml', line: null, message: 'no Cargo.toml found in this folder' })
  })

  it('gives the skipped summary a file', async () => {
    const list = await read({ 'src/lib.rs': 'fn f() {}\n', 'src/stray.rs': 'fn s() {}\n' })
    expect(list.problems[0]).toEqual({ file: 'src/lib.rs', line: null, message: 'skipped: 1 files and 0 macro calls not read' })
  })
})

describe('files of other packages', () => {
  it('names the member or path dependency a file belongs to', async () => {
    const list = await read({
      'Cargo.toml': '[package]\nname = "c"\n[workspace]\nmembers = ["crates/a", "crates/b"]\n[dependencies]\nz = { path = "./vendor/z", version = "1" }\n',
      'src/lib.rs': 'fn f() {}\n',
      'crates/a/Cargo.toml': '[package]\nname = "a"\n',
      'crates/a/src/lib.rs': 'fn a() {}\n',
      'crates/b/src/lib.rs': 'fn b() {}\n',
      'vendor/z/src/lib.rs': 'fn z() {}\n',
      'src/stray.rs': 'fn s() {}\n',
    })
    const by = (file: string) => list.problems.find((p) => p.file === file)?.message
    expect(by('crates/a/src/lib.rs')).toBe('file not read: belongs to another package: crates/a')
    expect(by('vendor/z/src/lib.rs')).toBe('file not read: belongs to another package: vendor/z')
    expect(by('src/stray.rs')).toBe('file not read: no `mod` reaches it')
    expect(by('Cargo.toml')).toBe('other packages, not read: crates/a, crates/b, vendor/z')
  })
})

describe('items written by a macro_rules transcriber', () => {
  it('takes pub and unsafe from the macro that writes the fn, wherever it is defined', async () => {
    const list = await read({
      'src/lib.rs': '#[macro_use]\nmod macros;\nffi_fn! {\n    /// Frees.\n    fn free(x: u8) {}\n}\nffi_fn! { pub(crate) fn kept() {} }\n',
      'src/macros.rs': 'macro_rules! ffi_fn {\n    ($(#[$d:meta])* fn $name:ident($($a:ident: $t:ty),*) $body:block) => {\n        #[no_mangle]\n        pub unsafe extern "C" fn $name($($a: $t),*) $body\n    };\n}\n',
    })
    const free = list.nodes.find((n) => n.id === 'c::free')
    expect(free?.visibility).toBe('pub')
    expect(free?.data.isUnsafe).toBe(true)
    expect(list.nodes.find((n) => n.id === 'c::kept')?.visibility).toBe('pub(crate)')
  })
})

describe('a folder of crates', () => {
  it('lists the crate folders inside a folder with no Cargo.toml', async () => {
    const files = new Map([['grep/Cargo.toml', '[package]\nname = "grep"\n'], ['grep/src/lib.rs', ''], ['ignore/Cargo.toml', '[package]\nname = "ignore"\n'], ['ignore/src/lib.rs', ''], ['ignore/tests/Cargo.toml', '']])
    const list = parseCrate(files, await nodeParser)
    expect(list.problems).toEqual([{ file: '', line: null, message: 'not a crate: contains 2 crates. Open one: grep, ignore', members: ['grep', 'ignore'] }])
  })
})
