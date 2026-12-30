import { ComponentDefinition } from './ComponentDefinition'
import { Diagram, type DiagramContext } from './Diagram'
import { Link } from './Link'
import { Placement } from './Placement'
import { Resource } from './Resource'
import { Shape } from './Shape'
import { copyTestBlocks } from './TestBlock'
import { DEFAULT_VIEWPORT, type Viewport } from './Viewport'
import type { DiagramDto, LinkDto, PlacementDto, ResourceDto, ShapeDto } from './WorkspaceSnapshot'

export function diagramToDto(d: Diagram, includeViewports: boolean): DiagramDto {
  const viewport = includeViewports ? { x: d.viewport.x, y: d.viewport.y, zoom: d.viewport.zoom } : { ...DEFAULT_VIEWPORT }
  return {
    id: d.id,
    viewport,
    placements: d.placements.map((p) => ({
      id: p.id,
      resourceId: p.resourceId,
      position: { x: p.position.x, y: p.position.y },
      size: p.size && { width: p.size.width, height: p.size.height },
    })),
    shapes: d.shapes.map(shapeToDto),
    links: d.links.map((l) => ({
      id: l.id,
      name: l.name,
      sourceId: l.sourceId,
      targetId: l.targetId,
      sourcePortId: l.sourcePortId,
      targetPortId: l.targetPortId,
      ...(l.waypoints.length > 0 && { waypoints: l.waypoints.map((p) => ({ x: p.x, y: p.y })) }),
    })),
  }
}

function shapeToDto(s: Shape): ShapeDto {
  return {
    id: s.id,
    kind: s.kind,
    name: s.name,
    position: { x: s.position.x, y: s.position.y },
    size: s.size && { width: s.size.width, height: s.size.height },
    ...(s.members.length > 0 && { members: [...s.members] }),
  }
}
export function buildShape(s: ShapeDto, ctx: DiagramContext): Shape {
  return new Shape(s.id, s.kind, s.name, s.position, ctx.onChange, s.size, ctx.lock, s.members)
}
// `viewports` overrides the stored viewport per Diagram id; others fall back to the snapshot's.
export function buildDiagram(dto: DiagramDto, ctx: DiagramContext, viewports?: ReadonlyMap<string, Viewport>): Diagram {
  const links = dto.links.map((l) => buildLink(l, ctx))
  const placements = dto.placements.map((p: PlacementDto) => new Placement(p.id, p.resourceId, p.position, ctx.onChange, p.size, ctx.lock))
  const shapes = (dto.shapes ?? []).map((s) => buildShape(s, ctx))
  return new Diagram(dto.id, ctx, viewports?.get(dto.id) ?? dto.viewport, links, placements, shapes)
}

export function buildLink(l: LinkDto, ctx: DiagramContext): Link {
  return new Link(l.id, l.name, ctx.onChange, l.sourceId, l.targetId, l.sourcePortId, l.targetPortId, l.waypoints, ctx.lock)
}

export function resourceToDto(r: Resource, includeViewports: boolean): ResourceDto {
  const d = r.definition
  return {
    id: r.id,
    kind: r.kind,
    name: r.name,
    typeId: r.typeId,
    ...(r.remote !== null && { remote: r.remote }),
    ...(r.format !== null && { format: r.format }),
    ...(r.note !== '' && { note: r.note }),
    ...(r.example !== null && r.example !== '' && { example: r.example }),
    ...(r.showPreview === true && { showPreview: true }),
    ...(r.importedFrom !== null && { importedFrom: r.importedFrom }),
    ...(r.path !== null && r.path !== '' && { path: r.path }),
    ...(r.members !== null && r.members.length > 0 && { members: [...r.members] }),
    ...(r.tests.length > 0 && { tests: copyTestBlocks(r.tests) }),
    ...(r.entries !== null && { entries: r.entries.map((e) => ({ ...e, ...(e.options && { options: [...e.options] }) })) }),
    component: d && {
      inputs: d.inputs.map((p) => ({ ...p })),
      outputs: d.outputs.map((p) => ({ ...p })),
      portNodes: d.portPlacements.map((n) => ({ id: n.id, portId: n.portId, position: n.position && { x: n.position.x, y: n.position.y } })),
      notes: d.notes,
      exceptionIds: [...d.exceptionIds],
      logIds: [...d.logIds],
      environmentVariableIds: [...d.environmentVariableIds],
      configurationIds: [...d.configurationIds],
      localVariables: d.localVariables.map((v) => ({ ...v })),
      diagram: diagramToDto(d.diagram, includeViewports),
    },
  }
}

export function buildResource(dto: ResourceDto, ctx: DiagramContext, viewports?: ReadonlyMap<string, Viewport>): Resource {
  const c = dto.component
  const definition = c && new ComponentDefinition(buildDiagram(c.diagram, ctx, viewports), ctx.onChange, ctx.ids, c, ctx.lock, ctx.resources)
  return new Resource(dto.id, dto.kind, dto.name, dto.typeId, definition, ctx.onChange, dto.remote ?? null, dto.format ?? null, dto.entries, ctx.lock, { notes: dto.note, example: dto.example, showPreview: dto.showPreview, importedFrom: dto.importedFrom, path: dto.path, members: dto.members, tests: dto.tests })
}

