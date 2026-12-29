import type { DeleteTarget } from './DeleteFlow'

export const NODE_CONFIRM_THRESHOLD = 5

// Pure so the rule is testable without a Workspace. `contentsLostBy` returns how many nodes of a component's
// child diagram the target takes with it (non-zero only when it removes the component's last placement).
export const DeletePolicy = {
  needsConfirmation(targets: readonly DeleteTarget[], contentsLostBy: (target: DeleteTarget) => number): boolean {
    if (targets.some((t) => t.kind === 'resource' || contentsLostBy(t) > 0)) return true
    return targets.filter((t) => t.kind === 'placement' || t.kind === 'shape').length >= NODE_CONFIRM_THRESHOLD
  },
}
