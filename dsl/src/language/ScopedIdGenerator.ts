import type { IdGenerator } from '../domain/IdGenerator'
// Ids from names instead of random UUIDs. The compiler sets a scope such as `res:Auth` before each domain call, and the
// call's first id is the scope itself, the next `scope#2`. The same text always gives the same ids, so an edit keeps the
// ids of everything it did not touch. Scopes contain no `#` (DSL names cannot), so two scopes never produce one id.
export class ScopedIdGenerator implements IdGenerator {
  private scope = 'unscoped'
  // Kept across scope changes, so entering a scope again continues its numbering instead of repeating an id.
  private readonly counts = new Map<string, number>()
  setScope(scope: string): void {
    this.scope = scope
  }
  next(): string {
    const n = (this.counts.get(this.scope) ?? 0) + 1
    this.counts.set(this.scope, n)
    return n === 1 ? this.scope : `${this.scope}#${n}`
  }
}
