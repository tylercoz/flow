/// <reference types="node" />
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { rustProfile } from '../../facts/rustProfile'
import { validateFactList } from '../../facts/validateFactList'
import type { FactList } from '../../facts/types'
import { parseCrate } from './parseCrate'
import { FIXTURES, nodeParser, readCrate } from './testing/nodeParser'

const CRATES = ['basic', 'links', 'tests', 'edge', 'macros', 'recover', 'targets', 'paths', 'wrappers', 'cargopaths', 'workspace', 'items']
const goldenPath = (crate: string) => fileURLToPath(new URL(`${crate}/expected.facts.json`, FIXTURES))

async function facts(crate: string): Promise<FactList> {
  return parseCrate(readCrate(crate), await nodeParser)
}
const ids = (list: FactList) => list.nodes.filter((n) => n.kind !== 'external').map((n) => n.id)
const link = (list: FactList, from: string, to: string, kind: string) => list.links.find((l) => l.from === from && l.to === to && l.kind === kind)
const node = (list: FactList, id: string) => list.nodes.find((n) => n.id === id)

describe('parseCrate golden files', () => {
  // Run with UPDATE_GOLDEN=1 to rewrite the files, then read the diff against fixtures/rust/README.md.
  for (const crate of CRATES) {
    it(`${crate}: matches expected.facts.json and is valid`, async () => {
      const list = await facts(crate)
      expect(validateFactList(list, rustProfile)).toEqual([])
      if (process.env.UPDATE_GOLDEN) writeFileSync(goldenPath(crate), JSON.stringify(list, null, 2) + '\n')
      expect(list).toEqual(JSON.parse(readFileSync(goldenPath(crate), 'utf8')))
    })
  }
})

describe('parseCrate against the README answer key', () => {
  it('basic: nodes, visibility, docs, consts', async () => {
    const list = await facts('basic')
    expect(ids(list)).toEqual([
      'basic', 'basic::foo', 'basic::foo::Foo', 'basic::foo::foo_fn', 'basic::inline', 'basic::inline::helper', 'basic::Point', 'basic::Shape', 'basic::Draw',
      'basic::<Point>', 'basic::<Point>::new', 'basic::<Point>::secret', 'basic::<Point as Draw>', 'basic::<Point as Draw>::draw', 'basic::make', 'basic::private_fn',
    ])
    expect(node(list, 'basic::foo::foo_fn')?.visibility).toBe('pub(crate)')
    expect(node(list, 'basic::<Point>::secret')?.visibility).toBe('private')
    expect(node(list, 'basic::<Point as Draw>::draw')?.visibility).toBe('pub')
    expect(node(list, 'basic::foo')?.file).toBe('src/foo.rs')
    expect(node(list, 'basic::foo::Foo')?.doc).toBe('A foo.')
    expect(node(list, 'basic::foo')?.doc).toBe('Module in its own file.')
    expect(node(list, 'basic')?.data.consts).toEqual([
      { name: 'MAX', form: 'const', type: 'u32', line: 51 },
      { name: 'NAME', form: 'static', type: '&str', line: 52 },
      { name: 'Id', form: 'type', type: 'u32', line: 53 },
    ])
    expect(link(list, 'basic::<Point as Draw>', 'basic::Draw', 'implements')?.certainty).toBe('proven')
    expect(link(list, 'basic::<Point as Draw>', 'basic::Point', 'implements')?.certainty).toBe('proven')
    expect(link(list, 'basic::make', 'basic::<Point>::new', 'calls')?.certainty).toBe('proven')
  })

  it('links: every link kind', async () => {
    const list = await facts('links')
    const s = 'links::<Store>'
    expect(link(list, 'links', 'links::model::Item', 'imports')?.certainty).toBe('proven')
    expect(link(list, 'links', 'links::model::AppError', 'imports')?.certainty).toBe('proven')
    expect(link(list, 'links', 'links::util', 'imports')?.certainty).toBe('approximate')
    expect(link(list, 'links', 'std', 'imports')?.certainty).toBe('proven')
    expect(link(list, 'links::model', 'links::util::double', 'imports')?.certainty).toBe('proven')
    expect(link(list, 'links::model', 'serde', 'imports')?.certainty).toBe('proven')
    expect(link(list, 'links::util', 'links::model::AppError', 'imports')?.certainty).toBe('proven')
    expect(link(list, 'links::Store', 'links::model::Item', 'uses type')?.certainty).toBe('proven')
    expect(link(list, `${s}::get`, 'links::model::Item', 'uses type')?.certainty).toBe('proven')
    expect(link(list, `${s}::load`, 'links::model::AppError', 'returns error')?.certainty).toBe('proven')
    expect(link(list, 'links::util::parse', 'links::model::AppError', 'returns error')?.certainty).toBe('proven')
    expect(link(list, `${s}::load`, 'links::util::parse', 'calls')?.certainty).toBe('proven')
    expect(link(list, `${s}::load`, `${s}::get`, 'calls')?.certainty).toBe('proven')
    expect(link(list, `${s}::run`, 'links::util::double', 'calls')?.certainty).toBe('proven')
    expect(link(list, `${s}::run`, `${s}::new`, 'calls')?.certainty).toBe('proven')
    expect(link(list, `${s}::run`, 'links::model::<Item>::touch', 'calls')?.certainty).toBe('proven')
    expect(link(list, `${s}::run`, 'links::util::helper', 'calls')?.certainty).toBe('proven')
    expect(link(list, 'links::model::<Item>::touch', 'links::util::double', 'calls')?.certainty).toBe('proven')
    expect(node(list, `${s}::load`)?.data.mayPanic).toBe(true)
    expect(node(list, `${s}::get`)?.data.mayPanic).toBe(false)
    expect(node(list, 'links::model::Item')?.attrs).toEqual(['derive(Clone,Serialize)'])
    expect(node(list, 'std')?.kind).toBe('external')
  })

  it('tests: isTest, attrs, and links out of the test module', async () => {
    const list = await facts('tests')
    const flagged = list.nodes.filter((n) => n.isTest).map((n) => n.id)
    expect(flagged).toEqual(['tests::stray_test', 'tests::tests', 'tests::tests::Fixture', 'tests::tests::<Fixture>', 'tests::tests::<Fixture>::new', 'tests::tests::helper', 'tests::tests::adds'])
    expect(node(list, 'tests::Counter')?.attrs).toEqual(['derive(Debug,Clone)'])
    expect(node(list, 'tests::old')?.attrs).toEqual(['deprecated'])
    expect(node(list, 'tests::tests')?.attrs).toEqual(['cfg(test)'])
    expect(link(list, 'tests::tests::adds', 'tests::tests::<Fixture>::new', 'calls')).toBeDefined()
    expect(link(list, 'tests::tests::adds', 'tests::tests::helper', 'calls')).toBeDefined()
    expect(link(list, 'tests::tests::adds', 'tests::add', 'calls')).toBeDefined()
    expect(link(list, 'tests::tests', 'tests', 'imports')?.certainty).toBe('approximate')
  })

  it('edge: #2 ids, hidden items, problems', async () => {
    const list = await facts('edge')
    expect(ids(list)).toEqual(['edge', 'edge::broken', 'edge::broken::ok', 'edge::missing', 'edge::Foo', 'edge::<Foo>', 'edge::<Foo>::a', 'edge::<Foo>#2', 'edge::<Foo>#2::b', 'edge::outer'])
    expect(list.problems.map((p) => [p.file, p.message.split(':')[0]])).toEqual([
      ['src/broken.rs', 'syntax error'],
      ['src/broken.rs', 'syntax error'],
      ['src/lib.rs', 'file not found for module missing'],
    ])
    expect(list.links).toEqual([])
  })
})

describe('parseCrate on odd input', () => {
  it('a child file of a #[cfg(test)] mod x; is a test', async () => {
    const files = new Map([
      ['Cargo.toml', '[package]\nname = "t"\n'],
      ['src/lib.rs', '#[cfg(test)]\nmod checks;\n'],
      ['src/checks.rs', 'fn one() {}\nmod deep { fn two() {} }\n'],
    ])
    const list = parseCrate(files, await nodeParser)
    expect(list.nodes.filter((n) => n.isTest).map((n) => n.id)).toEqual(['t::checks', 't::checks::one', 't::checks::deep', 't::checks::deep::two'])
  })

  it('finds foo/mod.rs and nested module files', async () => {
    const files = new Map([
      ['Cargo.toml', '[package]\nname = "my-crate"\n'],
      ['src/main.rs', 'mod a;\n'],
      ['src/a/mod.rs', 'mod b;\n'],
      ['src/a/b.rs', 'pub fn f() {}\n'],
    ])
    const list = parseCrate(files, await nodeParser)
    expect(ids(list)).toEqual(['my_crate', 'my_crate::a', 'my_crate::a::b', 'my_crate::a::b::f'])
    expect(validateFactList(list, rustProfile)).toEqual([])
  })

  it('reports a package with no root file or no Cargo.toml without crashing', async () => {
    const list = parseCrate(new Map(), await nodeParser)
    expect(list.nodes.map((n) => n.id)).toEqual(['crate'])
    expect(list.problems.map((p) => p.message)).toEqual(['no Cargo.toml found in this folder', 'no src/lib.rs or src/main.rs'])
    expect(validateFactList(list, rustProfile)).toEqual([])
  })

  it('links an unknown receiver to nothing when ten types have the method name', async () => {
    const impls = Array.from({ length: 10 }, (_, i) => `struct S${i};\nimpl S${i} { fn go(&self) {} }\n`).join('')
    const files = new Map([
      ['Cargo.toml', '[package]\nname = "c"\n'],
      ['src/lib.rs', `${impls}fn run() { let f = |x| x.go(); }\n`],
    ])
    const list = parseCrate(files, await nodeParser)
    expect(list.links.filter((l) => l.from === 'c::run' && l.kind === 'calls')).toHaveLength(0)
    expect(list.problems).toEqual([]) // the candidate count is an informational note, not a problem
  })

  it('reads the signature facts', async () => {
    const files = new Map([
      ['Cargo.toml', '[package]\nname = "s"\n'],
      ['src/lib.rs', 'pub struct P(pub u8, String);\nenum E { A, B(i32), C { x: u8 } }\ntrait T { fn m(&self, a: u8) -> u8; }\nimpl P { pub async unsafe fn f(&mut self, (a, b): (u8, u8)) -> Result<u8, E> { panic!() } }\n'],
    ])
    const list = parseCrate(files, await nodeParser)
    expect(node(list, 's::P')?.data.fields).toEqual([{ name: '0', type: 'u8' }, { name: '1', type: 'String' }])
    expect(node(list, 's::E')?.data.variants).toEqual([{ name: 'A', fields: [] }, { name: 'B', fields: [{ name: '0', type: 'i32' }] }, { name: 'C', fields: [{ name: 'x', type: 'u8' }] }])
    expect(node(list, 's::T')?.data.signatures).toEqual([{ name: 'm', params: [{ name: 'a', type: 'u8' }], returns: 'u8' }])
    expect(node(list, 's::<P>::f')?.data).toEqual({ params: [{ name: '(a, b)', type: '(u8, u8)' }], returns: 'Result<u8, E>', isAsync: true, isUnsafe: true, selfForm: '&mut self', mayPanic: true })
    expect(link(list, 's::<P>::f', 's::E', 'returns error')?.certainty).toBe('proven')
  })
})

describe('parseCrate reader defects', () => {
  it('macros: `~` inside a macro body is not a syntax error', async () => {
    const list = await facts('macros')
    expect(list.problems).toEqual([])
    expect(ids(list)).toEqual(['macros', 'macros::after_macro'])
  })

  it('a real syntax error outside a macro is still reported', async () => {
    const files = new Map([['Cargo.toml', '[package]\nname = "m"\n'], ['src/lib.rs', 'macro_rules! a { (~) => {} }\nfn f( {}\n']])
    const list = parseCrate(files, await nodeParser)
    expect(list.problems.length).toBeGreaterThan(0)
    expect(list.problems.every((p) => p.file === 'src/lib.rs' && p.line === 2)).toBe(true)
  })

  it('recover: a broken item is dropped, every other item and file stays', async () => {
    const list = await facts('recover')
    expect(ids(list)).toEqual(['recover', 'recover::good', 'recover::good::fine', 'recover::before', 'recover::after'])
    expect(list.problems.length).toBeGreaterThan(0)
    expect(list.problems.every((p) => p.file === 'src/lib.rs' && (p.line === 5 || p.line === 6))).toBe(true)
  })

  it('a broken function inside an inline module drops only that function', async () => {
    const files = new Map([['Cargo.toml', '[package]\nname = "i"\n'], ['src/lib.rs', 'mod m {\n    pub fn ok() {}\n    pub fn bad( {\n}\n    pub fn ok2() {}\n}\n']])
    const list = parseCrate(files, await nodeParser)
    expect(ids(list)).toEqual(['i', 'i::m', 'i::m::ok', 'i::m::ok2'])
  })

  it('targets: tests/, benches/ and examples/ files are read and are tests', async () => {
    const list = await facts('targets')
    expect(ids(list)).toEqual([
      'targets', 'targets::add', 'targets::tests', 'targets::tests::real', 'targets::tests#target', 'targets::tests#target::it', 'targets::tests#target::it::common', 'targets::tests#target::it::common::one', 'targets::tests#target::it::adds',
      'targets::benches#target', 'targets::benches#target::speed', 'targets::benches#target::speed::bench_add', 'targets::examples#target', 'targets::examples#target::demo', 'targets::examples#target::demo::main', 'targets::examples#target::x_y', 'targets::examples#target::x_y::main',
    ])
    expect(list.nodes.filter((n) => n.isTest).map((n) => n.id)).toEqual(ids(list).filter((i) => i.includes('#target')))
    expect(validateFactList(list, rustProfile)).toEqual([])
  })

  it('paths: #[path] on mod follows the Reference rules, ids stay by module path', async () => {
    const list = await facts('paths')
    expect(list.problems).toEqual([])
    expect(ids(list)).toEqual([
      'paths', 'paths::renamed', 'paths::renamed::kid', 'paths::renamed::kid::kid', 'paths::renamed::real', 'paths::plain', 'paths::plain::sib', 'paths::plain::sib::sib', 'paths::plain::i', 'paths::plain::i::x', 'paths::plain::i::x::x',
      'paths::outer', 'paths::outer::inner', 'paths::outer::inner::deep', 'paths::common', 'paths::common::shared',
      'paths::tests#target', 'paths::tests#target::lexical', 'paths::tests#target::lexical::again', 'paths::tests#target::lexical::again::kid', 'paths::tests#target::lexical::again::kid::kid', 'paths::tests#target::lexical::again::real',
    ].sort((a, b) => ids(list).indexOf(a) - ids(list).indexOf(b)))
    expect(node(list, 'paths::renamed')?.file).toBe('src/other/real.rs')
    expect(node(list, 'paths::common')?.file).toBe('shared/common.rs')
  })

  it('paths: a missing #[path] file and a path loop are problems, not crashes', async () => {
    const files = new Map(readCrate('paths'))
    files.set('src/lib.rs', `#[path = "nope.rs"]\nmod gone;\n#[path = "lib.rs"]\nmod again;\n`)
    const list = parseCrate(files, await nodeParser)
    expect(list.problems.map((p) => p.message).filter((m) => !/^(skipped|file not read)/.test(m))).toEqual(['file not found for module gone (path "nope.rs")', 'module file loop: src/lib.rs'])
  })

  it('caps problems at 50 and adds one summary', async () => {
    const files = new Map(readCrate('paths'))
    files.set('src/lib.rs', Array.from({ length: 60 }, (_, i) => `mod m${i};`).join('\n'))
    const list = parseCrate(files, await nodeParser)
    expect(list.problems).toHaveLength(51)
    expect(list.problems[50].message).toMatch(/^\d+ more problems$/)
  })})