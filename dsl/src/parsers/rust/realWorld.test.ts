import { describe, expect, it } from 'vitest'
import { implName } from '../../facts/factIds'
import { rustProfile } from '../../facts/rustProfile'
import { validateFactList } from '../../facts/validateFactList'
import type { FactList } from '../../facts/types'
import { parseCargo } from './cargo'
import { parseCrate } from './parseCrate'
import { nodeParser, readCrate } from './testing/nodeParser'

async function facts(crate: string): Promise<FactList> {
  const list = parseCrate(readCrate(crate), await nodeParser)
  expect(validateFactList(list, rustProfile)).toEqual([])
  return list
}
const ids = (list: FactList) => list.nodes.filter((n) => n.kind !== 'external').map((n) => n.id)
const node = (list: FactList, id: string) => list.nodes.find((n) => n.id === id)
const messages = (list: FactList) => list.problems.map((p) => p.message)

describe('items inside wrapper macros (D1)', () => {
  it('reads mod, fn, struct and nested wrappers; follows `mod x;` to its file', async () => {
    const list = await facts('wrappers')
    expect(ids(list)).toEqual([
      'wrappers', 'wrappers::fs', 'wrappers::fs::read', 'wrappers::open', 'wrappers::client', 'wrappers::client::Client',
      'wrappers::pick', 'wrappers::pick#2', 'wrappers::Deep', 'wrappers::tail',
    ])
    expect(node(list, 'wrappers::fs')?.file).toBe('src/fs.rs')
    expect(node(list, 'wrappers::open')?.lines).toEqual([11, 11])
  })

  it('marks wrapped nodes with the macro, and keeps the inner #![feature]', async () => {
    const list = await facts('wrappers')
    expect(node(list, 'wrappers::fs')?.attrs).toEqual(['macro:cfg_fs'])
    expect(node(list, 'wrappers::client')?.attrs).toEqual(['feature="client"', 'macro:cfg_feature'])
    expect(node(list, 'wrappers::Deep')?.attrs).toEqual(['macro:cfg_inner'])
    expect(node(list, 'wrappers::fs::read')?.attrs).toEqual([]) // inside the file, not wrapped
    expect(node(list, 'wrappers')?.data.consts).toEqual([{ name: 'COUNT', form: 'static', type: 'u32', line: 24 }])
  })

  it('never reads a macro_rules! body, nor a macro that is not a list of items', async () => {
    const list = await facts('wrappers')
    expect(ids(list)).not.toContain('wrappers::invented')
    expect(ids(list)).not.toContain('wrappers::invented_fn')
    expect(ids(list)).not.toContain('wrappers::Flags')
  })
})

describe('skipped code is reported (D2)', () => {
  it('starts with a count, then one problem per unreached file and per macro not read', async () => {
    const list = await facts('wrappers')
    expect(list.problems[0]).toEqual({ file: 'src/lib.rs', line: null, message: 'skipped: 2 files and 1 macro calls not read' })
    expect(list.problems).toContainEqual({ file: 'src/orphan.rs', line: null, message: 'file not read: no `mod` reaches it' })
    expect(list.problems).toContainEqual({ file: 'build.rs', line: null, message: 'file not read: build script' })
    expect(list.problems).toContainEqual({ file: 'src/lib.rs', line: 27, message: 'macro bitflags! holds items but is not a list of Rust items; not read' })
  })

  it('has no skipped line when everything was read', async () => {
    expect(messages(await facts('basic')).some((m) => m.startsWith('skipped'))).toBe(false)
  })
})

describe('Cargo.toml (D5)', () => {
  it('reads [lib] path, [[bin]] names and paths, and an inherited edition', () => {
    const c = parseCargo('[package]\nname = "a-b"\nedition.workspace = true\n[lib]\npath = "x/l.rs"\n[[bin]]\nname = "t"\npath = "c/t.rs"\n[[bin]]\nname = "o"\n')
    expect(c).toMatchObject({ name: 'a-b', edition: undefined, editionInherited: true, libPath: 'x/l.rs', bins: [{ name: 't', path: 'c/t.rs' }, { name: 'o', path: 'src/bin/o.rs' }] })
  })

  it('takes an inherited edition from [workspace.package] in the same file', () => {
    expect(parseCargo('[package]\nname = "r"\nedition = { workspace = true }\n[workspace.package]\nedition = "2018"\n').edition).toBe('2018')
  })

  it('does not take keys of other tables', () => {
    expect(parseCargo('[package]\nname = "p"\n[dependencies.foo]\nname = "x"\npath = "y"\n').libPath).toBeUndefined()
  })

  it('starts from the lib path and follows its mods; lists other targets as not read', async () => {
    const list = await facts('cargopaths')
    expect(ids(list)).toEqual(['cargo_paths', 'cargo_paths::inner', 'cargo_paths::inner::deep', 'cargo_paths::top'])
    expect(node(list, 'cargo_paths')?.file).toBe('lib/main_lib.rs')
    expect(list.problems).toContainEqual({ file: 'cmd/tool.rs', line: null, message: 'file not read: binary target `tool`' })
    expect(list.problems).toContainEqual({ file: 'src/bin/other.rs', line: null, message: 'file not read: binary target `other`' })
    expect(messages(list)).toContain('edition is inherited from a workspace Cargo.toml that is not in this folder')
  })

  it('names a workspace and lists its member folders', async () => {
    const list = await facts('workspace')
    expect(list.problems).toEqual([{ file: 'Cargo.toml', line: null, message: 'Cargo workspace, not a crate. Open one member folder: crates/a, crates/b, tools/x' }])
    expect(ids(list)).toEqual(['crate'])
  })
})

describe('tests/, benches/ and examples/ (D8)', () => {
  it('keep ids that cannot meet a real `mod tests`, with no hyphen', async () => {
    const list = await facts('targets')
    expect(ids(list)).toContain('targets::tests') // the real module from src/tests.rs
    expect(ids(list)).toContain('targets::tests::real')
    expect(ids(list)).toContain('targets::tests#target')
    expect(ids(list)).toContain('targets::tests#target::it')
    expect(ids(list)).toContain('targets::examples#target::x_y')
    expect(ids(list).filter((i) => i.includes('-'))).toEqual([])
    expect(node(list, 'targets::examples#target::x_y')?.file).toBe('examples/x-y.rs')
  })
})

describe('associated items and foreign items (D9)', () => {
  it('keeps trait and impl consts and types as facts', async () => {
    const list = await facts('items')
    expect(node(list, 'items::Sink')?.data.consts).toEqual([
      { name: 'NAME', form: 'assoc const', type: "&'static str", line: 2 },
      { name: 'Out', form: 'assoc type', type: '', line: 3 },
    ])
    expect(node(list, 'items::<S as Sink>')?.data.consts).toEqual([
      { name: 'NAME', form: 'assoc const', type: "&'static str", line: 10 },
      { name: 'Out', form: 'assoc type', type: 'u8', line: 11 },
    ])
    expect(node(list, 'items::<S>')?.data.consts).toEqual([{ name: 'K', form: 'assoc const', type: 'u32', line: 16 }])
  })

  it('keeps extern blocks as foreign facts of the module, with no node', async () => {
    const list = await facts('items')
    expect(node(list, 'items')?.data.foreign).toEqual([{ name: 'c_ext', params: [{ name: 'x', type: 'i32' }], returns: 'i32' }])
    expect(node(list, 'items')?.data.consts).toContainEqual({ name: 'ERRNO', form: 'static', type: 'i32', line: 21 })
    expect(ids(list)).not.toContain('items::c_ext')
  })
})

describe('type text (D10)', () => {
  it('keeps the space between two words', () => {
    expect(implName('Box<dyn std::error::Error>', 'SinkError')).toBe('<Box<dyn std::error::Error> as SinkError>')
    expect(implName('&mut  dyn\n Error')).toBe('<&mut dyn Error>')
    expect(implName('Vec < u8 >', 'Into < X >')).toBe('<Vec<u8> as Into<X>>')
    expect(implName('extern "C" fn ( u8 )')).toBe('<extern "C" fn(u8)>')
  })

  it('tells apart impls that share a label', async () => {
    const list = await facts('items')
    expect(['items::<S>', 'items::<S>#2', 'items::<S>#3'].map((i) => node(list, i)?.name)).toEqual(['<S>', '<S> cfg(unix)', '<S> cfg(not(unix))'])
  })

  it('gives impl nodes the full text in their ids', async () => {
    const list = await facts('items')
    expect(ids(list).filter((i) => i.includes(' as Error>') && !i.includes('::<S')).map((i) => i.slice('items::'.length))).toEqual([
      '<Box<dyn std::error::Error> as Error>',
      '<&mut dyn Error as Error>',
      '<*const u8 as Error>',
      "<Box<dyn for<'a>Fn(&'a u8)> as Error>",
      '<fn(&mut u8) as Error>',
    ])
  })
})
