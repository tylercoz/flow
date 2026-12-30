import type { FactList, FactNode } from '../../facts/types'
import { sample } from '../sample'

const fn = (id: string, parent: string, extra: Partial<FactNode> = {}): FactNode => ({
  id, kind: 'function', name: id.split('::').pop() ?? id, parent, file: 'src/lib.rs', lines: [10, 12],
  visibility: 'pub', attrs: [], isTest: false, doc: null, data: {}, ...extra,
})

// The shared sample plus what the hiding toggles and dashed links need: an unlinked private function,
// an unlinked test, and one approximate link inside module a.
export const demoList: FactList = {
  ...sample,
  nodes: [
    ...sample.nodes,
    fn('c::a::lonely', 'c::a', { visibility: 'private' }),
    fn('c::a::checks_f', 'c::a', { isTest: true, attrs: ['#[test]'] }),
  ],
  links: [
    ...sample.links,
    { from: 'c::a::checks_f', to: 'c::a::f', kind: 'calls', certainty: 'approximate', file: 'src/lib.rs', line: 20 },
  ],
}