import type { ComponentDefinition } from '../ComponentDefinition'
// Test-support only: a port is hidden until it has a node, so tests that link a port first show every port that has none.
export function showAllPorts(def: ComponentDefinition): void {
  const shown = new Set(def.portPlacements.map((n) => n.portId))
  const ids = [...def.inputs, ...def.outputs, ...def.localVariables, ...def.configurationEntries()].map((p) => p.id).concat(def.environmentVariableIds)
  def.addPortPlacements(ids.filter((portId) => !shown.has(portId)).map((portId) => ({ portId, position: { x: 0, y: 0 } })))
}
