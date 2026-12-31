// Language-neutral fact list (see dsl/docs/code-model.md). No language names here: kinds are
// plain strings checked against a LanguageProfile.

export type Visibility = 'pub' | 'pub(crate)' | 'pub(super)' | 'pub(in path)' | 'private'
export type Certainty = 'proven' | 'approximate'
export type SelfForm = 'none' | 'self' | '&self' | '&mut self'

export interface Field { readonly name: string; readonly type: string }
export interface Variant { readonly name: string; readonly fields: readonly Field[] }
export interface ConstFact { readonly name: string; readonly form: 'const' | 'static' | 'type' | 'assoc const' | 'assoc type'; readonly type: string; readonly line: number }
export interface Signature { readonly name: string; readonly params: readonly Field[]; readonly returns: string | null }

/** Kind-specific facts. Every key is optional; a parser sets only those its kind holds. */
export interface NodeData {
  readonly language?: string // root only
  readonly edition?: string // root only
  readonly fields?: readonly Field[] // struct
  readonly variants?: readonly Variant[] // enum
  readonly signatures?: readonly Signature[] // trait: listed, not nodes
  readonly consts?: readonly ConstFact[] // module; trait and impl hold their associated consts and types
  readonly foreign?: readonly Signature[] // module: fns of extern { } blocks, listed, not nodes
  readonly target?: string // impl: type text
  readonly trait?: string | null // impl: trait text
  readonly params?: readonly Field[] // function, method
  readonly returns?: string | null // function, method
  readonly isAsync?: boolean
  readonly isUnsafe?: boolean
  readonly selfForm?: SelfForm // method
  readonly mayPanic?: boolean
  readonly nestedItems?: number // function, method: fns, structs, enums, traits and impls written inside the body; not nodes
  readonly unresolvedCalls?: number // function: calls with an unknown receiver and a name on several types, left unlinked
  readonly macroRules?: number // module: `macro_rules!` definitions it holds; not nodes
}

export interface FactNode {
  readonly id: string
  readonly kind: string
  readonly name: string
  readonly parent: string | null // null for the root and for external nodes
  readonly file: string // '/' separators, relative to the package root; '' for external nodes. A parser reads files in sortPaths order so ids are stable.
  readonly lines: readonly [first: number, last: number]
  readonly visibility: Visibility
  readonly attrs: readonly string[]
  readonly isTest: boolean // also true when a parent has #[cfg(test)], even when the attribute sits in the parent's file
  readonly doc: string | null
  readonly data: NodeData
}

export interface FactLink {
  readonly from: string
  readonly to: string
  readonly kind: string
  readonly certainty: Certainty
  readonly file: string
  readonly line: number
  readonly count?: number // set when hiding merges links onto one pair; absent means 1
  readonly source?: 'scip' // set when a compiler fact (rust-analyzer SCIP) proved or added the link
}

/** A note about input the parser could not read. Never a crash. */
export interface Problem { readonly file: string; readonly line: number | null; readonly message: string; readonly members?: readonly string[] } // members: crate folders to open, on a not-a-crate problem

export interface FactList {
  readonly language: string
  readonly root: string // id of the root node
  readonly nodes: readonly FactNode[]
  readonly links: readonly FactLink[]
  readonly problems: readonly Problem[]
}

export interface KindSpec {
  readonly label: string
  readonly contains: readonly string[]
  readonly hasInside: boolean // false: no open button
}

export interface LanguageProfile {
  readonly language: string
  readonly idSeparator: string
  readonly rootKind: string
  readonly externalKind: string // leaf node for other crates, std and dependencies
  readonly kinds: Readonly<Record<string, KindSpec>>
  readonly linkKinds: readonly string[] // link kinds this language can prove
}
