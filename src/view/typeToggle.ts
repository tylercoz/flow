import type { TypeExpression } from '../domain/TypeExpression'
// Adds the id when absent and removes it when present. Clearing every type also clears `nullable`, which means nothing on an untyped expression.
export function toggleType(expr: TypeExpression, id: string): TypeExpression {
  const typeIds = expr.typeIds.includes(id) ? expr.typeIds.filter((t) => t !== id) : [...expr.typeIds, id]
  return { typeIds, nullable: typeIds.length > 0 && expr.nullable }
}
