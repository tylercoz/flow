import type { ResourceKind } from '../domain/ResourceKinds'
import type { ShapeKind } from '../domain/Shape'
// Kept out of the React components so the pure MenuModel can use them.
export const KIND_LABELS: Record<ResourceKind, string> = {
  database: 'Database',
  repository: 'Repository',
  artifact: 'Artifact',
  user: 'User',
  'input-object': 'Input object',
  component: 'Component',
  text: 'Text',
  configuration: 'Configuration',
  directory: 'Directory',
  library: 'Library',
}
export const SHAPE_LABELS: Record<ShapeKind, string> = { box: 'Box', diamond: 'Diamond', frame: 'Frame' }
