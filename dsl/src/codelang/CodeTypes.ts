import type { Field, SelfForm, Visibility } from '../facts/types'

// The facts of one node header, collected before the node is built.
export type Draft = {
  attrs: string[]
  isTest: boolean
  doc: string | null
  visibility: Visibility | null
  file: string | null
  lines: [number, number] | null
  params: Field[]
  returns: string | null
  selfForm: SelfForm
  isAsync: boolean
  isUnsafe: boolean
  mayPanic: boolean
  edition: string | null
  lang: string | null
  forTrait: string | null
}
