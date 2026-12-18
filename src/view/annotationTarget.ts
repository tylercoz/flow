import type { Annotation } from '../domain/Annotation'
import { locatePlacements, type PlacementLocation } from '../domain/PlacementLocator'
import type { Workspace } from '../domain/Workspace'
import { displayName } from './displayName'
type Source = Pick<Workspace, 'diagrams' | 'resources' | 'types'>
export type AnnotationTarget = { label: string; location: PlacementLocation | null }
/** The name of what an Annotation is about and where to reveal it; `location` is null when the Resource has no Placement. */
export function annotationTarget(workspace: Source, annotation: Annotation): AnnotationTarget {
  if (annotation.targetKind === 'resource') {
    const resource = workspace.resources.get(annotation.targetId)
    return {
      label: resource ? displayName(resource, workspace.types, 'Unnamed') : 'Deleted',
      location: resource ? (locatePlacements(workspace, resource.id)[0] ?? null) : null,
    }
  }
  // A Placement does not know its own Level, so the owning Resource is found by looking through each one's locations.
  for (const resource of workspace.resources.all) {
    const location = locatePlacements(workspace, resource.id).find((l) => l.placementId === annotation.targetId)
    if (location) return { label: displayName(resource, workspace.types, 'Unnamed'), location }
  }
  return { label: 'Deleted', location: null }
}
