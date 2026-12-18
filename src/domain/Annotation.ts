export const ANNOTATION_KINDS = ['decision', 'issue', 'todo', 'change', 'edge-case', 'assumption'] as const
export type AnnotationKind = (typeof ANNOTATION_KINDS)[number]
export const ANNOTATION_STATUSES = ['open', 'done'] as const
export type AnnotationStatus = (typeof ANNOTATION_STATUSES)[number]
export type AnnotationTargetKind = 'resource' | 'placement'
// An assumption on a component Resource is how a component's assumptions are recorded; there is no separate field.
export type Annotation = {
  id: string
  kind: AnnotationKind
  text: string
  status: AnnotationStatus
  targetId: string
  targetKind: AnnotationTargetKind
}
export type NewAnnotation = Omit<Annotation, 'id' | 'status'> & { status?: AnnotationStatus }
export type AnnotationFilter = { kind?: AnnotationKind; status?: AnnotationStatus }
