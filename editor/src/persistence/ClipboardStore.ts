import type { Position, Size } from '../domain/NodeBounds'
import type { Fragment } from '../domain/WorkspaceSnapshot'

export const CLIPBOARD_KEY = 'flow.clipboard'

export type CopiedPortNode = { id: string; portId: string; position: Position }

// Sizes are captured at copy time because the copied Placements may be on another Level when pasted.
// Port nodes belong to one component's Level, so the Diagram they came from decides whether a paste may use them.
export interface Copied {
  fragment: Fragment
  portNodes: readonly CopiedPortNode[]
  fromDiagramId: string
  sizes: ReadonlyMap<string, Size>
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isPosition = (v: unknown): v is Position => isRecord(v) && isNumber(v.x) && isNumber(v.y)
const isSize = (v: unknown): v is Size => isRecord(v) && isNumber(v.width) && isNumber(v.height)
const isObjectArray = (v: unknown): v is Record<string, unknown>[] => Array.isArray(v) && v.every(isRecord)

// Checks the outer shape only; the Fragment items are validated by Workspace.paste when used.
function parse(text: string): Copied | null {
  const raw: unknown = JSON.parse(text)
  if (!isRecord(raw) || !isRecord(raw.fragment) || typeof raw.fromDiagramId !== 'string') return null
  const { placements, shapes, links } = raw.fragment
  if (!isObjectArray(placements) || !isObjectArray(shapes) || !isObjectArray(links)) return null
  const { portNodes, sizes } = raw
  if (!Array.isArray(portNodes) || !Array.isArray(sizes)) return null
  const ports = portNodes.every((n) => isRecord(n) && typeof n.id === 'string' && typeof n.portId === 'string' && isPosition(n.position))
  const entries = sizes.every((e) => Array.isArray(e) && e.length === 2 && typeof e[0] === 'string' && isSize(e[1]))
  if (!ports || !entries) return null
  return {
    fragment: raw.fragment as unknown as Fragment,
    portNodes: portNodes as CopiedPortNode[],
    fromDiagramId: raw.fromDiagramId,
    sizes: new Map(sizes as [string, Size][]),
  }
}

// Keeps the copy in localStorage so it survives a reload and is shared between tabs. It never expires.
export class ClipboardStore {
  private corrupt = false
  private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

  constructor(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = window.localStorage) {
    this.storage = storage
  }

  /** True when the last `load` found stored data it could not read (and discarded it). */
  get lastLoadWasCorrupt(): boolean {
    return this.corrupt
  }

  /** Returns false when the browser refused to store the copy (quota, private mode). */
  save(copied: Copied): boolean {
    try {
      this.storage.setItem(CLIPBOARD_KEY, JSON.stringify({ ...copied, sizes: [...copied.sizes] }))
      return true
    } catch {
      return false
    }
  }

  load(): Copied | null {
    this.corrupt = false
    let text: string | null
    try {
      text = this.storage.getItem(CLIPBOARD_KEY)
    } catch {
      return null
    }
    if (text === null) return null
    try {
      const copied = parse(text)
      if (copied) return copied
    } catch {
      // Malformed JSON is handled like a wrong shape below.
    }
    this.corrupt = true
    try {
      this.storage.removeItem(CLIPBOARD_KEY)
    } catch {
      // Nothing more can be done; the next save overwrites the entry.
    }
    return null
  }
}
