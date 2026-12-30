import type { LanguageProfile } from './types'

// Section 1 and 3 of dsl/docs/code-model.md.
export const rustProfile: LanguageProfile = {
  language: 'rust',
  idSeparator: '::',
  rootKind: 'package',
  externalKind: 'external',
  kinds: {
    package: { label: 'crate', contains: ['module', 'struct', 'enum', 'trait', 'impl', 'function'], hasInside: true },
    module: { label: 'module', contains: ['module', 'struct', 'enum', 'trait', 'impl', 'function'], hasInside: true },
    struct: { label: 'struct', contains: [], hasInside: false },
    enum: { label: 'enum', contains: [], hasInside: false },
    trait: { label: 'trait', contains: [], hasInside: false },
    impl: { label: 'impl', contains: ['method'], hasInside: true },
    function: { label: 'function', contains: [], hasInside: false },
    method: { label: 'method', contains: [], hasInside: false },
    external: { label: 'external', contains: [], hasInside: false },
  },
  linkKinds: ['imports', 'uses type', 'implements', 'calls', 'returns error'],
}
