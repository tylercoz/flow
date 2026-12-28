// What a port, config entry or local variable carries: a union of Data Types, optionally nullable. An empty list means
// untyped. Types are referenced by id, so renaming a type updates every expression that uses it.
export type TypeExpression = { typeIds: readonly string[]; nullable: boolean }
// `nameOf` returns undefined for an id with no Data Type, which is skipped rather than shown as a blank.
export function formatType(expr: TypeExpression, nameOf: (id: string) => string | undefined): string {
  const names = expr.typeIds.map(nameOf).filter((n): n is string => !!n)
  return names.length === 0 ? '' : `${names.join(' | ')}${expr.nullable ? '?' : ''}`
}
export function usesType(expr: Pick<TypeExpression, 'typeIds'>, id: string): boolean {
  return expr.typeIds.includes(id)
}
