import type { FactLink, FactList, FactNode } from '../facts/types'

const node = (id: string, kind: string, parent: string | null, extra: Partial<FactNode> = {}): FactNode => ({
  id, kind, name: id.split('::').pop() ?? id, parent, file: parent === null ? '' : 'src/lib.rs', lines: [1, 2],
  visibility: 'pub', attrs: [], isTest: false, doc: null, data: {}, ...extra,
})
const link = (from: string, to: string, extra: Partial<FactLink> = {}): FactLink => ({ from, to, kind: 'calls', certainty: 'proven', file: 'src/lib.rs', line: 3, ...extra })

// root > a (module) > a::f, a::g; root > b (module) > b::h; external std.
export const sample: FactList = {
  language: 'rust',
  root: 'c',
  nodes: [
    node('c', 'package', null, { data: { language: 'rust', edition: '2021' } }),
    node('c::a', 'module', 'c'),
    node('c::a::f', 'function', 'c::a', { data: { params: [{ name: 'x', type: 'u8' }], returns: 'u8', mayPanic: true } }),
    node('c::a::g', 'function', 'c::a', { visibility: 'private' }),
    node('c::b', 'module', 'c', { visibility: 'private' }),
    node('c::b::h', 'function', 'c::b'),
    node('std', 'external', null),
  ],
  links: [link('c::a::f', 'c::b::h'), link('c::a::g', 'c::b::h', { certainty: 'approximate' }), link('c::a::f', 'c::a::g'), link('c::b::h', 'std')],
  problems: [],
}
