import type { SourceRange } from '../language/diagnostics'
import type { Visibility } from '../facts/types'

export type Param = { name: string; type: string }

// One fact word of a node header. The binder decides which kinds may hold which fact.
export type FactAst =
  | { key: 'vis'; value: Visibility; range: SourceRange }
  | { key: 'flag'; name: 'async' | 'unsafe' | 'test' | 'panics'; range: SourceRange }
  | { key: 'text'; name: 'edition' | 'lang' | 'file' | 'doc' | 'attr' | 'self' | 'for'; value: string; range: SourceRange }
  | { key: 'lines'; first: number; last: number; range: SourceRange }
  | { key: 'params'; params: Param[]; range: SourceRange }
  | { key: 'returns'; value: string; range: SourceRange }

export type NodeAst = {
  type: 'node'
  kind: string // the kind word as written, matched to the profile by label
  name: string
  facts: FactAst[]
  members: MemberAst[]
  range: SourceRange // kind word
  nameRange: SourceRange
}

export type MemberAst =
  | NodeAst
  | { type: 'field'; name: string; valueType: string; range: SourceRange }
  | { type: 'variant'; name: string; fields: Param[]; range: SourceRange }
  | { type: 'const' | 'static' | 'type'; name: string; valueType: string; line: number; range: SourceRange }
  | { type: 'signature' | 'foreign'; name: string; params: Param[]; returns: string | null; range: SourceRange }

export type ExternalAst = { type: 'external'; name: string; range: SourceRange }

export type LinkAst = {
  type: 'link'
  from: string
  to: string
  kind: string
  certainty: string
  at: { file: string; line: number } | null
  count: number | null
  range: SourceRange
  fromRange: SourceRange
  toRange: SourceRange
  kindRange: SourceRange
  certaintyRange: SourceRange
}

export type ProblemAst = { type: 'problem'; message: string; file: string; line: number | null; range: SourceRange }

export type TopAst = NodeAst | ExternalAst | LinkAst | ProblemAst
export type FileAst = { file: string; items: TopAst[] }
