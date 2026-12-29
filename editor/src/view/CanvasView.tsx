import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import {
  Background,
  ConnectionMode,
  NodeChangeset,
  Panel,
  ReactFlow,
  ViewportPortal,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type OnNodesChange,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { Position, Size } from '../domain/NodeBounds'
import { align, distribute, snapCentre, type AlignMode, type Axis } from '../domain/Geometry'
import { frameMemberIds, sizeLookup, defaultSizeOf } from './frameSelection'
import type { Diagram } from '../domain/Diagram'
import type { Viewport } from '../domain/Viewport'
import { DomainError } from '../domain/DomainError'
import type { Notifier } from '../domain/Notifier'
import type { ClipboardStore, Copied, CopiedPortNode } from '../persistence/ClipboardStore'
import { useApp } from './AppProvider'
import type { DeleteFlow } from './DeleteFlow'
import { LinkEdge } from './LinkEdge'
import { PlacementNode } from './PlacementNode'
import { PortNode } from './PortNode'
import { PortVisibilityList } from './PortVisibilityList'
import { RenameContext } from './RenameInput'
import { ResourcePicker } from './ResourcePicker'
import { ShapeNode } from './ShapeNode'
import { ResourceIcon } from './resourceIcons'
import type { ResourceKind } from '../domain/ResourceKinds'
import type { TransformPlan } from '../domain/ResourceTransformer'
import { ContextMenu } from './ContextMenu'
import { menuFor, parseAction, type MenuTarget } from './MenuModel'
import { boxesOf, bringUpOrigin } from './menuGeometry'
import { planTransform } from './transformPlan'
import { TransformConfirm } from './TransformConfirm'
import { KIND_LABELS } from './kindLabels'
import { toEdges, toNodes } from './DiagramProjector'
import { RenameController } from './RenameController'
import { NO_GUIDES, guides as alignmentGuides, lockAxis, type Guides } from './DragAssist'
import { DUPLICATE_OFFSET, clipboardAction } from './clipboardShortcut'
import { offsetToCenter } from './pasteOffset'
import { NODE_SIZE } from './nodeSize'
import { selectionKey } from './selectionKey'
import { useStore } from './useStore'

// Also the Background's gap, so snapped nodes land on the visible dots.
const GRID_SIZE = 20
// Flow units within which a dragged node's edge or centre counts as aligned with another node's.
const GUIDE_TOLERANCE = 5
// Guides are drawn as very long lines in flow units, so they cross the visible canvas at any zoom or pan.
const GUIDE_EXTENT = 100000
// React Flow's default minimum is 0.5, which is too close for large diagrams.
const MIN_ZOOM = 0.1
const snap = (v: number) => Math.round(v / GRID_SIZE) * GRID_SIZE
const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent)

function centreOf(el: HTMLElement | null): { x: number; y: number } | null {
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

// Where the top-left of Placements moved into a component lands on its Level, clear of the input port column.
const MOVE_ORIGIN = { x: 160, y: 0 }
// Must be module-level: a new object per render would make React Flow remount every node.
const nodeTypes = { placement: PlacementNode, port: PortNode, shape: ShapeNode }
const edgeTypes = { link: LinkEdge }

/** The single selected Placement, Shape or Link of the current Level, or null. */
type CanvasSelection = { kind: 'placement' | 'shape' | 'link'; id: string } | null

interface CanvasViewProps {
  /** Shared with ConfirmDialog; deletions from the Delete key go through it. */
  deleteFlow: DeleteFlow
  /** Called whenever the selection changes, including when it is cleared (e.g. after a Level change or deletion). */
  onSelectionChange: (selection: CanvasSelection) => void
  /** Placement id to select and centre once its Level is showing; null when there is none. */
  reveal: string | null
  /** Called once the reveal has been applied. */
  onRevealed: () => void
  /** Starts Find for a Resource; used by the context menu. */
  onFind: (resourceId: string) => void
}

export function CanvasView({ deleteFlow, onSelectionChange, reveal, onRevealed, onFind }: CanvasViewProps) {
  const { navigator, notifier, views, clipboard } = useApp()
  useStore(navigator)
  useStore(views)
  // Lives here, not in Level, so the mode survives navigating to another Level.
  const [gridMode, setGridMode] = useState(false)
  // Where each Level was last panned or zoomed to, saved or not. A read-only view cannot save its viewport, and
  // switching view remounts the Level, so this is what keeps the canvas where the user left it.
  const [viewports] = useState(() => new Map<string, Viewport>())
  const diagram = navigator.current
  // Keyed by Diagram id so each Level remounts and applies its own saved defaultViewport. The view is part of the
  // key because it changes the Handles of every node, which React Flow only re-measures on a fresh mount.
  return (
    <Level key={`${diagram.id}:${views.signature}`} gridMode={gridMode} onGridModeChange={setGridMode} viewports={viewports} diagram={diagram} notifier={notifier} clipboard={clipboard} deleteFlow={deleteFlow} onSelectionChange={onSelectionChange} reveal={reveal} onRevealed={onRevealed} onFind={onFind} />
  )
}

interface LevelProps extends CanvasViewProps {
  gridMode: boolean
  onGridModeChange: (on: boolean) => void
  diagram: Diagram
  notifier: Notifier
  clipboard: ClipboardStore
  viewports: Map<string, Viewport>
}

function Level({ gridMode, onGridModeChange, viewports, diagram, notifier, clipboard, deleteFlow, onSelectionChange, reveal, onRevealed, onFind }: LevelProps) {
  const { workspace, scheduler, navigator, history, views, launcher } = useApp()
  // Read at render, and the Level remounts when the view changes, so this is the view the Level was built for.
  const readOnly = views.readOnly
  const sideHandles = !views.isOn('ports')
  const [rename] = useState(() => new RenameController(scheduler, () => !views.readOnly))
  // Level is keyed by Diagram id, so unmounting is a Level change and must drop any pending or active Rename.
  useEffect(
    () => () => {
      rename.cancel()
      rename.end()
    },
    [rename],
  )
  const lastSelection = useRef(selectionKey([], []))
  const version = useStore(workspace).getVersion()
  // Null at the root. A Level is keyed by its Diagram, so the owner never changes while this Level is mounted.
  const owner = navigator.currentComponent
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(toNodes(diagram, owner))
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(toEdges(diagram, sideHandles))
  const [syncedVersion, setSyncedVersion] = useState(version)
  const { screenToFlowPosition, setCenter, getZoom, getNodes } = useReactFlow()
  // Where the context menu was opened (screen), the flow point a new Placement will take, and what it was opened on:
  // `ids` are the selected Placements and Shapes, `subject` the clicked node or Link.
  const [menu, setMenu] = useState<{ screen: { x: number; y: number }; point: { x: number; y: number }; target: MenuTarget; ids: string[]; subject?: string } | null>(null)
  const [transforming, setTransforming] = useState<{ resourceId: string; kind: ResourceKind; plan: TransformPlan; needsType: boolean } | null>(null)
  const [picking, setPicking] = useState<{ kind: ResourceKind; point: { x: number; y: number } } | null>(null)
  // Ids of elements just created by paste; selected on the next model sync (state, not a ref, because the sync runs during render).
  const [pendingFocus, setPendingFocus] = useState<ReadonlySet<string> | null>(null)

  // React Flow needs local state to animate drags and selection, so rebuild it from the model
  // whenever the model changes, carrying `selected` over so a rename doesn't drop the selection.
  if (syncedVersion !== version) {
    setSyncedVersion(version)
    // Freshly created elements replace the previous selection.
    const selected = pendingFocus ?? new Set([...nodes, ...edges].filter((e) => e.selected).map((e) => e.id))
    setPendingFocus(null)
    // React Flow hides a node it has not measured, so a rebuilt node without its old size vanished for one paint and a
    // press in that frame (the right-click that ends a Rename) fell through to the pane.
    const measured = new Map(nodes.map((n) => [n.id, n.measured]))
    setNodes(toNodes(diagram, owner).map((n) => ({ ...n, selected: selected.has(n.id), measured: measured.get(n.id) })))
    setEdges(toEdges(diagram, sideHandles).map((e) => ({ ...e, selected: selected.has(e.id) })))
  }

  // Waits for the Level that holds the Placement: a reveal for another Level stays pending until navigation remounts this one.
  useEffect(() => {
    const placement = reveal ? diagram.placement(reveal) : undefined
    if (!placement) return
    const size = placement.size ?? NODE_SIZE
    setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === placement.id })))
    void setCenter(placement.position.x + size.width / 2, placement.position.y + size.height / 2, { zoom: getZoom() })
    onRevealed()
  }, [reveal, diagram, setNodes, setCenter, getZoom, onRevealed])

  // Hiding drops the Links of the port's nodes, which History can undo.
  const hidePort = (portId: string) => {
    owner?.removePortPlacements(owner.portPlacements.filter((n) => n.portId === portId).map((n) => n.id))
  }
  const onConnect = ({ source, target, sourceHandle, targetHandle }: Connection) => {
    // Every Handle is a port, so a missing id is a wiring bug.
    if (!sourceHandle || !targetHandle) throw new Error('Connection used an unknown Handle')
    try {
      diagram.addLink(source, target, sourceHandle, targetHandle)
    } catch (e) {
      if (!(e instanceof DomainError)) throw e
      notifier.post('link', e.message, 'transient')
    }
  }

  // Deletion is routed through DeleteFlow (confirmation, cascade), so React Flow must not delete by itself.
  const onBeforeDelete = async ({ nodes: gone, edges: goneEdges }: { nodes: Node[]; edges: Edge[] }) => {
    const goneIds = new Set(gone.map((n) => n.id))
    // Checked first and as a whole: refusing to leave a port without a node must not delete the rest of the selection.
    try {
      owner?.removePortPlacements(gone.filter((n) => n.type === 'port').map((n) => n.id))
    } catch (e) {
      if (!(e instanceof DomainError)) throw e
      notifier.post('delete', e.message, 'transient')
      return false
    }
    // Edges attached to a deleted node are handled by the cascade, and must survive a pending confirmation.
    deleteFlow.requestMany(diagram, [
      ...gone.filter((n) => n.type !== 'port').map((n) => ({ kind: n.type === 'shape' ? ('shape' as const) : ('placement' as const), id: n.id })),
      ...goneEdges.filter((e) => !goneIds.has(e.source) && !goneIds.has(e.target)).map((e) => ({ kind: 'link' as const, id: e.id })),
    ])
    return false
  }

  // A port node keeps its position on the component, so it moves on every Level that shows that component.
  const savePosition = (n: Node) => {
    if (n.type === 'port') owner?.setPortPlacementPosition(n.id, n.position)
    else (diagram.placement(n.id) ?? diagram.shape(n.id))?.setPosition(n.position)
  }
  // Drops land on the component under the pointer, not on one the dragged boxes merely overlap, so repositioning
  // a node next to a component never moves it by accident.
  const componentUnder = (e: ReactMouseEvent | MouseEvent | TouchEvent, movedIds: ReadonlySet<string>): string | undefined => {
    const point = 'changedTouches' in e ? e.changedTouches[0] : e
    if (!point || movedIds.size === 0) return undefined
    return document
      .elementsFromPoint(point.clientX, point.clientY)
      .map((el) => el.closest<HTMLElement>('.react-flow__node')?.dataset.id)
      .find((id) => id && !movedIds.has(id) && diagram.resourceOf(id)?.definition)
  }
  // Placements and Shapes can both be dropped into a component; port nodes belong to this Level.
  const placementIds = (moved: Node[]) => new Set(moved.filter((n) => n.type === 'placement' || n.type === 'shape').map((n) => n.id))
  // The class only restyles the node (see index.css); it is applied to local React Flow state, not the model.
  const [dropTarget, setDropTarget] = useState<string | undefined>()
  const hoverComponent = (e: ReactMouseEvent | MouseEvent | TouchEvent, moved: Node[]) => {
    const id = componentUnder(e, placementIds(moved))
    if (id === dropTarget) return
    setDropTarget(id)
    setNodes((ns) => ns.map((n) => ({ ...n, className: n.id === id ? 'drop-target' : undefined })))
  }
  const dropIntoComponent = (e: ReactMouseEvent | MouseEvent | TouchEvent, moved: Node[]): boolean => {
    const movedIds = placementIds(moved)
    const targetId = componentUnder(e, movedIds)
    setDropTarget(undefined)
    setNodes((ns) => ns.map((n) => ({ ...n, className: undefined })))
    if (!targetId) return false
    // One group, so the copy into the component and the removal here are one undo step.
    history.beginGroup()
    try {
      workspace.moveIntoComponent(diagram, movedIds, targetId, MOVE_ORIGIN)
    } catch (err) {
      if (!(err instanceof DomainError)) throw err
      notifier.post('move', err.message, 'transient')
    } finally {
      history.endGroup()
    }
    return true
  }
  // Where each dragged node was when the drag began; empty when no drag is in progress.
  const dragStart = useRef(new Map<string, Position>())
  const shiftHeld = useRef(false)
  const [guideLines, setGuideLines] = useState<Guides>(NO_GUIDES)
  const boxOf = (n: Node, position: Position) => ({ id: n.id, ...position, width: n.measured?.width ?? n.width ?? NODE_SIZE.width, height: n.measured?.height ?? n.height ?? NODE_SIZE.height })
  // React Flow reports the raw pointer position, so axis lock and centre snapping are applied here, both while
  // the change is emitted and again to the nodes React Flow hands to the drag handlers.
  const assist = (n: Node, position: Position): Position => {
    const start = dragStart.current.get(n.id)
    const locked = shiftHeld.current && start ? lockAxis(start, position) : position
    return gridMode ? snapCentre(boxOf(n, locked), GRID_SIZE) : locked
  }
  const onAssistedNodesChange: OnNodesChange<Node> = (changes) =>
    onNodesChange(
      new NodeChangeset(
        changes.toArray().map((c) => {
          const node = c.type === 'position' && c.position && dragStart.current.size > 0 ? nodes.find((n) => n.id === c.id) : undefined
          return node && c.type === 'position' && c.position ? { ...c, position: assist(node, c.position) } : c
        }),
      ),
    )
  const startDrag = (e: ReactMouseEvent | MouseEvent | TouchEvent, moved: Node[]) => {
    rename.cancel()
    shiftHeld.current = e.shiftKey
    dragStart.current = new Map(moved.map((n) => [n.id, { ...n.position }]))
  }
  const onDrag = (e: ReactMouseEvent | MouseEvent | TouchEvent, moved: Node[]) => {
    hoverComponent(e, moved)
    shiftHeld.current = e.shiftKey
    const primary = moved[0]
    if (!e.shiftKey || !primary) return setGuideLines(NO_GUIDES)
    const movedIds = new Set(moved.map((n) => n.id))
    const found = alignmentGuides(
      boxOf(primary, assist(primary, primary.position)),
      nodes.filter((n) => !movedIds.has(n.id)).map((n) => boxOf(n, n.position)),
      GUIDE_TOLERANCE,
    )
    setGuideLines((prev) => (JSON.stringify(prev) === JSON.stringify(found) ? prev : found))
  }
  const onDragStop = (e: ReactMouseEvent | MouseEvent | TouchEvent, moved: Node[]) => {
    const placed = moved.map((n) => ({ ...n, position: assist(n, n.position) }))
    dragStart.current = new Map()
    shiftHeld.current = false
    setGuideLines(NO_GUIDES)
    if (dropIntoComponent(e, placed)) return
    // One group, so the moves and the membership they change are one undo step.
    history.beginGroup()
    try {
      placed.forEach(savePosition)
      refreshFrames()
    } finally {
      history.endGroup()
    }
  }
  // React Flow fixes the set of dragged nodes when the drag begins, so a Frame's members must already be selected
  // by then. Pointer-down precedes it, and the nodes selected here are the ones the drag moves.
  const selectFrameMembers = (e: ReactPointerEvent) => {
    // Only a primary press drags. A right-click selecting the members made the menu's Delete remove them with the Frame.
    if (readOnly || e.button !== 0 || (e.target as HTMLElement).closest('.react-flow__resize-control')) return
    const id = (e.target as HTMLElement).closest<HTMLElement>('.react-flow__node')?.dataset.id
    if (!id || diagram.shape(id)?.kind !== 'frame') return
    const ids = frameMemberIds(id, (f) => diagram.shape(f)?.members ?? [])
    if (ids.size === 0) return
    const members = new Set(ids)
    ids.add(id)
    setNodes((ns) => ns.map((n) => (ids.has(n.id) ? { ...n, selected: true } : n)))
    // The members are selected only for this drag. Left selected, the next drag of one of them to take it out of the
    // Frame moved the Frame along, so it never left. A timeout lets React Flow finish its own drag end first.
    window.addEventListener('pointerup', () => setTimeout(() => setNodes((ns) => ns.map((n) => (members.has(n.id) ? { ...n, selected: false } : n)))), { once: true })
  }
  // React Flow selects every Link touching a boxed node, but a Link to a node outside the box is not inside it.
  const selectLinksInBox = () => {
    const inside = new Set(getNodes().filter((n) => n.selected).map((n) => n.id))
    setEdges((es) => es.map((x) => ({ ...x, selected: inside.has(x.source) && inside.has(x.target) })))
  }
  const openMenu = (e: { clientX: number; clientY: number }, target: MenuTarget, ids: string[] = [], subject?: string) => {
    const point = screenToFlowPosition({ x: e.clientX, y: e.clientY })
    setMenu({ screen: { x: e.clientX, y: e.clientY }, point: gridMode ? { x: snap(point.x), y: snap(point.y) } : point, target, ids, subject })
  }
  const isBox = (n: Node) => n.type === 'placement' || n.type === 'shape'
  // A node outside the selection is selected alone, as a right-click on it acts on it, not on the old selection.
  const onNodeContextMenu = (e: ReactMouseEvent, node: Node) => {
    e.preventDefault()
    // A port node has no actions: it is edited on its component.
    if (readOnly || !isBox(node)) return
    const ids = node.selected ? nodes.filter((n) => n.selected && isBox(n)).map((n) => n.id) : [node.id]
    if (!node.selected) {
      setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === node.id })))
      setEdges((es) => es.map((x) => ({ ...x, selected: false })))
    }
    const resource = diagram.resourceOf(node.id)
    openMenu(e, node.type === 'shape' || !resource ? { kind: 'shape', selectedCount: ids.length } : { kind: 'placement', resourceKind: resource.kind, selectedCount: ids.length }, ids, node.id)
  }
  const onEdgeContextMenu = (e: ReactMouseEvent, edge: Edge) => {
    e.preventDefault()
    if (readOnly) return
    setNodes((ns) => ns.map((n) => ({ ...n, selected: false })))
    setEdges((es) => es.map((x) => ({ ...x, selected: x.id === edge.id })))
    openMenu(e, { kind: 'link' }, [], edge.id)
  }

  // Keyboard events carry no pointer position, so the last one seen over the canvas is kept for paste.
  const cursor = useRef<{ x: number; y: number } | null>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const refreshFrames = useCallback(
    () =>
      diagram.refreshFrames(
        sizeLookup(getNodes(), (id) => (diagram.placement(id) ?? diagram.shape(id))?.size, (id) => defaultSizeOf(diagram.shape(id)?.kind === 'frame')),
      ),
    [diagram, getNodes],
  )
  // A new port node lands at the centre of the canvas, where the user is looking.
  const showPort = (portId: string) => {
    const screen = centreOf(canvas.current)
    if (!owner || !screen) return
    const point = screenToFlowPosition(screen)
    const [added] = owner.addPortPlacements([{ portId, position: gridMode ? { x: snap(point.x), y: snap(point.y) } : point }])
    setPendingFocus(new Set([added.id]))
  }

  // A rejected paste (MISSING_RESOURCE, REFERENCE_CYCLE) changes nothing, so the reason is posted instead of thrown.
  const paste = useCallback(
    (copied: Copied, offset: { x: number; y: number }) => {
      // One group, so a selection of Placements and port nodes is one undo step.
      history.beginGroup()
      try {
        const { placements, shapes } = copied.fragment
        const added = placements.length + shapes.length > 0 ? workspace.paste(diagram, copied.fragment, offset) : { placements: [], shapes: [], links: [] }
        // Port nodes copied on another Level have no port here to show, so they are left out.
        const ported =
          owner && copied.fromDiagramId === diagram.id
            ? owner.addPortPlacements(copied.portNodes.map((n) => ({ portId: n.portId, position: { x: n.position.x + offset.x, y: n.position.y + offset.y } })))
            : []
        refreshFrames()
        setPendingFocus(new Set([...added.placements, ...added.shapes, ...added.links, ...ported].map((x) => x.id)))
      } catch (err) {
        if (!(err instanceof DomainError)) throw err
        notifier.post('paste', err.message, 'transient')
      } finally {
        history.endGroup()
      }
    },
    [history, workspace, diagram, owner, refreshFrames, notifier],
  )
  // Returns false when the clipboard holds nothing to paste. The point is a screen position: the pointer for the menu,
  // the last pointer position or the canvas centre for the keyboard, which has none.
  const pasteAt = useCallback(
    (screen: { x: number; y: number } | null): boolean => {
      const copied = clipboard.load()
      if (!copied) {
        if (clipboard.lastLoadWasCorrupt) notifier.post('paste', 'The copied items could not be read.', 'transient')
        return false
      }
      rename.cancel()
      if (!screen) return true
      const { fragment, portNodes, sizes } = copied
      paste(copied, offsetToCenter({ placements: [...fragment.placements, ...fragment.shapes, ...portNodes] }, screenToFlowPosition(screen), sizes))
      return true
    },
    [clipboard, notifier, rename, paste, screenToFlowPosition],
  )
  // Null when nothing selected can be copied, so acting on nothing keeps the previous copy instead of clearing it.
  const copiedSelection = useCallback((): Copied | null => {
    const selected = nodes.filter((n) => n.selected)
    const ids = new Set(selected.filter((n) => n.type === 'placement' || n.type === 'shape').map((n) => n.id))
    const portNodes = selected.flatMap((n): CopiedPortNode[] => {
      const portId = n.type === 'port' ? owner?.portPlacement(n.id)?.portId : undefined
      return portId ? [{ id: n.id, portId, position: { x: n.position.x, y: n.position.y } }] : []
    })
    if (ids.size === 0 && portNodes.length === 0) return null
    const sizes = new Map<string, Size>()
    for (const n of nodes) {
      const copiedNode = ids.has(n.id) || portNodes.some((p) => p.id === n.id)
      if (copiedNode && n.measured?.width && n.measured.height) sizes.set(n.id, { width: n.measured.width, height: n.measured.height })
    }
    return { fragment: workspace.copy(diagram, ids), portNodes, fromDiagramId: diagram.id, sizes }
  }, [nodes, owner, workspace, diagram])
  const copySelection = useCallback(() => {
    const copied = copiedSelection()
    if (copied && !clipboard.save(copied)) notifier.post('paste', 'The items could not be copied.', 'transient')
    return copied !== null
  }, [copiedSelection, clipboard, notifier])
  // Duplicate bypasses the clipboard so it doesn't overwrite what the user copied.
  const duplicateSelection = useCallback(() => {
    const copied = copiedSelection()
    if (!copied) return false
    rename.cancel()
    paste(copied, { x: DUPLICATE_OFFSET, y: DUPLICATE_OFFSET })
    return true
  }, [copiedSelection, rename, paste])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Dialogs sit over the canvas and own the keyboard.
      if (document.querySelector('[aria-modal="true"]')) return
      if (readOnly) return
      const action = clipboardAction(e, isMac)
      if (!action) return
      if (action === 'paste') {
        // Before the pointer has moved over the canvas there is no cursor to aim at, so the canvas centre stands in.
        const screen = cursor.current ?? centreOf(canvas.current)
        // The default is only cancelled when something is pasted, so the browser's own paste still works otherwise.
        if (screen && pasteAt(screen)) e.preventDefault()
        return
      }
      // Cmd+D is the browser's bookmark shortcut, so it is only taken over when it does something.
      const done = action === 'copy' ? copySelection() : duplicateSelection()
      if (done) e.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [readOnly, pasteAt, copySelection, duplicateSelection])

  const notify = (key: string, e: unknown) => {
    if (!(e instanceof DomainError)) throw e
    notifier.post(key, e.message, 'transient')
  }
  const selectedTargets = (ids: readonly string[]) => ids.map((id) => ({ kind: diagram.shape(id) ? ('shape' as const) : ('placement' as const), id }))
  const nodeSize = () => sizeLookup(getNodes(), (id) => (diagram.placement(id) ?? diagram.shape(id))?.size, (id) => defaultSizeOf(diagram.shape(id)?.kind === 'frame'))
  const arrange = (ids: readonly string[], compute: (boxes: ReturnType<typeof boxesOf>) => Map<string, Position>) => {
    // One group, so the move and the Frame membership it changes are one undo step.
    history.beginGroup()
    try {
      diagram.moveNodes(compute(boxesOf(ids, (id) => (diagram.placement(id) ?? diagram.shape(id))?.position, nodeSize())))
      refreshFrames()
    } catch (err) {
      notify('move', err)
    } finally {
      history.endGroup()
    }
  }
  const bringUp = (ids: readonly string[]) => {
    const parent = navigator.parent()
    const componentPlacement = parent?.diagram.placement(parent.componentPlacementId)
    if (!parent || !componentPlacement) return
    // One group, so the copy above and the removal here are one undo step.
    history.beginGroup()
    try {
      const { droppedLinks } = workspace.relocate(diagram, parent.diagram, new Set(ids), bringUpOrigin(componentPlacement))
      if (droppedLinks > 0) notifier.post('move', `${droppedLinks} ${droppedLinks === 1 ? 'link crossing' : 'links crossing'} the boundary ${droppedLinks === 1 ? 'was' : 'were'} removed.`, 'transient')
    } catch (err) {
      notify('move', err)
    } finally {
      history.endGroup()
    }
  }
  const startTransform = (resourceId: string, kind: ResourceKind) => {
    try {
      setTransforming({ resourceId, kind, ...planTransform(workspace, resourceId, kind) })
    } catch (err) {
      notify('transform', err)
    }
  }
  const openEditor = (resourceId: string) => {
    const kind = workspace.resources.get(resourceId)?.kind
    if (kind === 'component') launcher.openDefinition(resourceId)
    else if (kind === 'configuration') launcher.openEntries(resourceId)
    else if (kind === 'directory' || kind === 'library') launcher.openMembers(resourceId)
  }
  const addResource = (kind: ResourceKind, point: Position) => {
    // Text has no fields besides its content, so it is typed in place instead of through the picker.
    if (kind === 'text') {
      // One group, so the new Placement and the Frame membership it gains are one undo step.
      history.beginGroup()
      try {
        const placed = workspace.createPlacedResource(diagram, { kind, name: '' }, point)
        refreshFrames()
        rename.start(placed.id)
      } finally {
        history.endGroup()
      }
    } else setPicking({ kind, point })
  }
  // A Shape has nothing to pick or choose, so it is created in place and named right away.
  const addShape = (kind: Parameters<typeof diagram.addShape>[0], point: Position) => {
    // One group, so the new Frame and the nodes it encloses are one undo step.
    history.beginGroup()
    try {
      const shape = diagram.addShape(kind, '', point)
      refreshFrames()
      rename.start(shape.id)
    } finally {
      history.endGroup()
    }
  }
  const runMenuAction = (actionId: string) => {
    if (!menu) return
    const { type, arg } = parseAction(actionId)
    const { ids, subject, point, screen } = menu
    setMenu(null)
    const resourceId = subject ? diagram.placement(subject)?.resourceId : undefined
    switch (type) {
      case 'rename':
      case 'edit-label':
        if (subject) rename.start(subject)
        break
      case 'edit':
        if (resourceId) openEditor(resourceId)
        break
      case 'duplicate':
        duplicateSelection()
        break
      case 'copy':
        copySelection()
        break
      case 'delete':
        deleteFlow.requestMany(diagram, selectedTargets(ids))
        break
      case 'delete-link':
        if (subject) deleteFlow.request(diagram, { kind: 'link', id: subject })
        break
      case 'find':
        if (resourceId) onFind(resourceId)
        break
      case 'bring-up':
        bringUp(ids)
        break
      case 'transform':
        if (resourceId && arg) startTransform(resourceId, arg as ResourceKind)
        break
      case 'align':
        arrange(ids, (boxes) => align(boxes, arg as AlignMode))
        break
      case 'distribute':
        arrange(ids, (boxes) => distribute(boxes, arg as Axis))
        break
      case 'add':
        addResource(arg as ResourceKind, point)
        break
      case 'add-shape':
        addShape(arg as Parameters<typeof diagram.addShape>[0], point)
        break
      case 'paste':
        pasteAt(screen)
        break
    }
  }
  const menuItems = menu
    ? menuFor(menu.target, { readOnly, hasParent: navigator.parent() !== null, canPaste: menu.target.kind === 'canvas' && clipboard.load() !== null })
    : []

  return (
    <RenameContext.Provider value={rename}>
      <div
        ref={canvas}
        className={dropTarget ? 'drop-active' : undefined}
        style={{ width: '100%', height: '100%' }}
        onPointerDownCapture={selectFrameMembers}
        onPointerMove={(e) => {
          cursor.current = { x: e.clientX, y: e.clientY }
        }}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onEdgeDoubleClick={(_, edge) => rename.start(edge.id)}
          // A read-only view shows the diagram as it is: nothing moves, connects or is deleted.
          nodesDraggable={!readOnly}
          nodesConnectable={!readOnly}
          deleteKeyCode={readOnly ? null : 'Backspace'}
          defaultViewport={{ ...(viewports.get(diagram.id) ?? diagram.viewport) }}
          onNodesChange={onAssistedNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeDragStart={(e, _, moved) => startDrag(e, moved)}
          // Dragging one member of a multi-selection moves all of them, so persist every moved node.
          onNodeDragStop={(e, __, moved) => onDragStop(e, moved)}
          onNodeDrag={(e, __, moved) => onDrag(e, moved)}
          onSelectionDrag={onDrag}
          onSelectionDragStart={startDrag}
          onSelectionEnd={selectLinksInBox}
          onSelectionDragStop={onDragStop}
          // Loose mode lets a side handle (one source and one target Handle per side) start or end a Link.
          connectionMode={ConnectionMode.Loose}
          onPaneContextMenu={(e) => {
            e.preventDefault()
            if (!readOnly) openMenu(e as ReactMouseEvent, { kind: 'canvas' })
          }}
          onNodeContextMenu={onNodeContextMenu}
          onEdgeContextMenu={onEdgeContextMenu}
          // A click that only clears a selection or dismisses the open menu must not open another one. React Flow
          // clears the selection after this handler runs, so `nodes` and `edges` still show what the click deselects.
          onPaneClick={(e) => {
            const deselects = nodes.some((n) => n.selected) || edges.some((x) => x.selected)
            if (menu || deselects) setMenu(null)
            else if (!readOnly) openMenu(e, { kind: 'canvas' })
          }}
          onMoveStart={() => setMenu(null)}
          // Left-drag on empty canvas draws a selection box; pan moves to middle/right mouse (and scroll/trackpad).
          selectionOnDrag
          // React Flow's default Shift selection key starts a selection box even from a node, so Shift+drag on a node never
          // moved it and axis lock (36) was unreachable. Shift stays a multi-select key for clicks.
          selectionKeyCode={null}
          multiSelectionKeyCode={['Meta', 'Control', 'Shift']}
          panOnDrag={[1, 2]}
          panOnScroll
          // The saved viewport is part of the model, so a read-only view pans and zooms without saving it.
          onMoveEnd={(_, viewport) => {
            viewports.set(diagram.id, viewport)
            if (!readOnly) diagram.setViewport(viewport)
          }}
          onConnect={onConnect}
          onBeforeDelete={onBeforeDelete}
          onSelectionChange={({ nodes: n, edges: e }) => {
            // React Flow re-reports the selection whenever this inline callback's identity changes (every render),
            // so without this guard any re-render within the Rename Delay cancelled the pending Rename.
            const key = selectionKey(n.map((x) => x.id), e.map((x) => x.id))
            if (key === lastSelection.current) return
            lastSelection.current = key
            rename.cancel()
            // A port node has nothing to inspect: it is edited on its component.
            if (n.length + e.length !== 1 || n[0]?.type === 'port') return onSelectionChange(null)
            onSelectionChange(
              n.length ? { kind: n[0].type === 'shape' ? 'shape' : 'placement', id: n[0].id } : { kind: 'link', id: e[0].id },
            )
          }}
          // Double-click renames a Placement or Link, so it must not also zoom.
          zoomOnDoubleClick={false}
          minZoom={MIN_ZOOM}
        >
          <Background gap={GRID_SIZE} />
          <ViewportPortal>
            {guideLines.vertical.map((x) => (
              <div key={`v${x}`} className="drag-guide" style={{ left: x, top: -GUIDE_EXTENT, width: 1, height: 2 * GUIDE_EXTENT }} />
            ))}
            {guideLines.horizontal.map((y) => (
              <div key={`h${y}`} className="drag-guide" style={{ left: -GUIDE_EXTENT, top: y, width: 2 * GUIDE_EXTENT, height: 1 }} />
            ))}
          </ViewportPortal>
          <Panel position="top-right" className="canvas-controls">
            {owner && <PortVisibilityList owner={owner} disabled={readOnly} onShow={showPort} onHide={hidePort} />}
            {/* The component being viewed is the last step of the trail; a read-only view opens the dialog read-only. */}
            {owner && (
              <button type="button" title="Edit this component's definition" onClick={() => launcher.openDefinition(navigator.trail().at(-1)!.id)}>
                Edit definition
              </button>
            )}
            <button type="button" aria-pressed={gridMode} title="Lock placements to the grid" onClick={() => onGridModeChange(!gridMode)}>
              Snap
            </button>
          </Panel>
        </ReactFlow>
        {menu && menuItems.length > 0 && (
          <ContextMenu
            items={menuItems}
            at={menu.screen}
            onSelect={runMenuAction}
            onClose={() => setMenu(null)}
            icon={(id) => {
              const { type, arg } = parseAction(id)
              return type === 'add' || type === 'add-shape' ? <ResourceIcon kind={arg as ResourceKind} /> : null
            }}
          />
        )}
        {transforming && (
          <TransformConfirm
            kindLabel={KIND_LABELS[transforming.kind]}
            plan={transforming.plan}
            needsType={transforming.needsType}
            onCancel={() => setTransforming(null)}
            onConfirm={(typeId) => {
              try {
                workspace.transformResource(transforming.resourceId, transforming.kind, typeId ? { typeId } : {})
              } catch (err) {
                notify('transform', err)
              }
              setTransforming(null)
            }}
          />
        )}
        {picking && <ResourcePicker kind={picking.kind} diagram={diagram} position={picking.point} onPlaced={refreshFrames} onClose={() => setPicking(null)} />}
      </div>
    </RenameContext.Provider>
  )
}
