export type SideChannelKind = 'exception' | 'log'
// An ordered, de-duplicated list of catalog ids. Exceptions and logs share it because both are extra
// output handles outside a component and link-accepting port nodes inside it.
// Mutators do not notify: the owning ComponentDefinition decides when to.
export class SideChannel {
  readonly kind: SideChannelKind
  private _ids: string[]
  constructor(kind: SideChannelKind, ids: readonly string[] = []) {
    this.kind = kind
    this._ids = [...new Set(ids)]
  }
  get ids(): readonly string[] {
    return this._ids
  }
  set(ids: readonly string[]): void {
    this._ids = [...new Set(ids)]
  }
  drop(id: string): void {
    this._ids = this._ids.filter((i) => i !== id)
  }
}
