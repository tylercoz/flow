import { DomainError } from '../domain/DomainError'
import type { ResourceKind } from '../domain/ResourceKinds'
import { ResourceTransformer, type TransformPlan } from '../domain/ResourceTransformer'
import type { Workspace } from '../domain/Workspace'
/**
 * What a Transform would lose, so the user can confirm first. A typed target kind needs a Data Type when the
 * Resource has none: the plan is then computed with the first type and `needsType` asks the dialog for the choice.
 */
export function planTransform(workspace: Workspace, resourceId: string, kind: ResourceKind): { plan: TransformPlan; needsType: boolean } {
  const resource = workspace.resources.get(resourceId)
  if (!resource) throw new DomainError('MISSING_RESOURCE', 'The resource no longer exists.')
  const kindOf = (id: string) => workspace.resources.get(id)?.kind
  try {
    return { plan: ResourceTransformer.plan(resource, kind, workspace.allDiagrams(), kindOf), needsType: false }
  } catch (e) {
    if (!(e instanceof DomainError) || e.code !== 'TYPE_REQUIRED') throw e
    return { plan: ResourceTransformer.plan(resource, kind, workspace.allDiagrams(), kindOf, { typeId: workspace.types[0]?.id }), needsType: true }
  }
}
