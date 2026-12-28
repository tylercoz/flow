import type { Annotation, AnnotationFilter, NewAnnotation } from './Annotation'
import type { IdGenerator } from './IdGenerator'

// Silent on purpose, like Catalog: the Workspace notifies once per operation, so History records one undo step each.
export class AnnotationStore {
  // Replaced, never mutated, so readers holding `all` see a stable snapshot.
  private list: readonly Annotation[]
  private readonly ids: IdGenerator
  constructor(ids: IdGenerator, list: readonly Annotation[] = []) {
    this.ids = ids
    this.list = list.map((a) => ({ ...a }))
  }
  get all(): readonly Annotation[] {
    return this.list
  }
  add(spec: NewAnnotation): Annotation {
    const annotation: Annotation = { ...spec, status: spec.status ?? 'open', id: this.ids.next() }
    this.list = [...this.list, annotation]
    return annotation
  }
  update(id: string, patch: Partial<Pick<Annotation, 'kind' | 'text' | 'status'>>): void {
    this.list = this.list.map((a) => (a.id === id ? { ...a, ...patch } : a))
  }
  remove(id: string): void {
    this.list = this.list.filter((a) => a.id !== id)
  }
  removeTarget(targetId: string): void {
    this.list = this.list.filter((a) => a.targetId !== targetId)
  }
  filter({ kind, status }: AnnotationFilter): readonly Annotation[] {
    return this.list.filter((a) => (kind === undefined || a.kind === kind) && (status === undefined || a.status === status))
  }
  replace(list: readonly Annotation[]): void {
    this.list = list.map((a) => ({ ...a }))
  }
}
