import type * as Monaco from 'monaco-editor/editor/editor.api'
import { ANNOTATION_KINDS, RESOURCE_KINDS } from '../language/Ast'
export const LANGUAGE_ID = 'flow'
// Every word that starts a statement or an attribute; the parser accepts any of them as a name elsewhere.
export const KEYWORDS: readonly string[] = [
  'project', 'description', 'type', 'enum', 'struct', 'exception', 'log', 'env', 'diagram', 'inside', 'use', 'as', 'in', 'out', 'throws', 'logs',
  'config', 'var', 'note', 'example', 'format', 'remote', 'path', 'contains', 'preview', 'optional', 'multiple', 'validate', 'entry', 'options',
  'section', 'defines', 'done', 'box', 'diamond', 'frame', 'on', 'self',
  ...RESOURCE_KINDS,
  ...ANNOTATION_KINDS,
]
// Registered once; Monaco keeps the language for the page's lifetime.
export function registerFlowLanguage(monaco: typeof Monaco): void {
  if (monaco.languages.getLanguages().some((l) => l.id === LANGUAGE_ID)) return
  monaco.languages.register({ id: LANGUAGE_ID })
  monaco.languages.setMonarchTokensProvider(LANGUAGE_ID, {
    keywords: [...KEYWORDS],
    tokenizer: {
      root: [
        [/\/\/.*$/, 'comment'],
        [/\/\*/, 'comment', '@comment'],
        [/"""/, 'string', '@tripleString'],
        [/"([^"\\]|\\.)*$/, 'string.invalid'],
        [/"/, 'string', '@string'],
        [/->/, 'operator'],
        [/[{}[\]]/, '@brackets'],
        [/[:|?=,.]/, 'delimiter'],
        [/(input-object|edge-case)\b/, 'keyword'],
        [/[A-Za-z_]\w*/, { cases: { '@keywords': 'keyword', '@default': 'identifier' } }],
      ],
      comment: [
        [/[^/*]+/, 'comment'],
        [/\*\//, 'comment', '@pop'],
        [/[/*]/, 'comment'],
      ],
      string: [
        [/[^\\"]+/, 'string'],
        [/\\./, 'string.escape'],
        [/"/, 'string', '@pop'],
      ],
      tripleString: [
        [/[^"]+/, 'string'],
        [/"""/, 'string', '@pop'],
        [/"/, 'string'],
      ],
    },
  } as Monaco.languages.IMonarchLanguage)
  monaco.languages.setLanguageConfiguration(LANGUAGE_ID, {
    comments: { lineComment: '//', blockComment: ['/*', '*/'] },
    brackets: [
      ['{', '}'],
      ['[', ']'],
    ],
    autoClosingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '"', close: '"', notIn: ['string', 'comment'] },
    ],
    surroundingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '"', close: '"' },
    ],
  })
}
