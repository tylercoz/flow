import type { ComponentDefinition } from './ComponentDefinition'
import type { ConfigEntry } from './ConfigEntry'
import { DomainError } from './DomainError'
import { EditLock } from './EditLock'
import { ResourceMembers } from './ResourceMembers'
import { copyTestBlocks, type TestBlock } from './TestBlock'
import { handleIds, hasExample, hasFormat, hasMembers, kindInvariantError, RESOURCE_KINDS, type HandleRole, type ResourceKind } from './ResourceKinds'

// Optional extras kept off the positional parameter list so existing calls keep working.
export type ResourceExtras = {
  notes?: string
  example?: string
  showPreview?: boolean
  importedFrom?: string
  path?: string
  members?: readonly string[]
  tests?: readonly TestBlock[]
}
export class Resource {
  readonly id: string
  readonly kind: ResourceKind
  readonly definition: ComponentDefinition | null
  private _name: string
  private _typeId: string | null
  private _remote: string | null
  private _format: string | null
  private _entries: ConfigEntry[] | null
  private _note: string
  private _example: string | null
  private _showPreview: boolean | null
  private readonly _importedFrom: string | null
  private _path: string | null
  private _members: string[] | null
  private _tests: TestBlock[]
  private readonly onChange: () => void
  private readonly lock: EditLock

  constructor(
    id: string,
    kind: ResourceKind,
    name: string,
    typeId: string | null,
    definition: ComponentDefinition | null,
    onChange: () => void,
    remote: string | null = null,
    format: string | null = null,
    entries: readonly ConfigEntry[] = [],
    lock: EditLock = new EditLock(),
    extras: ResourceExtras = {},
  ) {
    this.lock = lock
    const invalid = kindInvariantError(kind, typeId, definition !== null)
    if (invalid) throw new DomainError('INVALID_RESOURCE', invalid)
    this.id = id
    this.kind = kind
    this._name = name
    this._typeId = typeId
    this.definition = definition
    // Only a repository has a remote; a new one starts empty rather than null so the field shows in the Inspector.
    this._remote = kind === 'repository' ? (remote ?? '') : null
    // Only an artifact or configuration has a format; like the remote, it starts empty so the field shows in the Inspector.
    this._format = hasFormat(kind) ? (format ?? '') : null
    this._entries = kind === 'configuration' ? entries.map((e) => ({ ...e })) : null
    this._note = extras.notes ?? ''
    this._example = hasExample(kind) ? (extras.example ?? '') : null
    this._showPreview = kind === 'configuration' ? (extras.showPreview ?? false) : null
    this._importedFrom = kind === 'component' ? (extras.importedFrom ?? null) : null
    this._path = kind === 'directory' ? (extras.path ?? '') : null
    this._members = hasMembers(kind) ? ResourceMembers.dedupe(extras.members ?? []) : null
    this._tests = copyTestBlocks(extras.tests ?? [])
    this.onChange = onChange
  }
  // Any kind can have unit tests.
  get tests(): readonly TestBlock[] {
    return this._tests
  }
  get path(): string | null {
    return this._path
  }
  get members(): readonly string[] | null {
    return this._members
  }
  get name(): string {
    return this._name
  }
  get typeId(): string | null {
    return this._typeId
  }
  get remote(): string | null {
    return this._remote
  }
  get format(): string | null {
    return this._format
  }
  get entries(): readonly ConfigEntry[] | null {
    return this._entries
  }
  // Separate from definition.notes, which belongs to a component's definition.
  get note(): string {
    return this._note
  }
  get example(): string | null {
    return this._example
  }
  get showPreview(): boolean | null {
    return this._showPreview
  }
  get importedFrom(): string | null {
    return this._importedFrom
  }
  // Read live from the definition, so a port edit shows in every Diagram with no copying.
  handleIds(role: HandleRole): readonly string[] {
    return handleIds(this.kind, this.definition, role)
  }
  setName(name: string): void {
    this.lock.assertEditable()
    this._name = name
    this.onChange()
  }
  // Stored as typed, like the name: the Inspector edits it per keystroke, so a half-typed URL must be accepted.
  setRemote(remote: string): void {
    this.lock.assertEditable()
    if (this.kind !== 'repository') {
      throw new DomainError('INVALID_RESOURCE', `A ${this.kind} resource cannot have a remote.`)
    }
    this._remote = remote
    this.onChange()
  }
  // Stored as typed, like the name.
  setNote(note: string): void {
    this.lock.assertEditable()
    this._note = note
    this.onChange()
  }
  setTests(blocks: readonly TestBlock[]): void {
    this.lock.assertEditable()
    this._tests = copyTestBlocks(blocks)
    this.onChange()
  }
  setExample(example: string): void {
    this.lock.assertEditable()
    if (!hasExample(this.kind)) {
      throw new DomainError('INVALID_RESOURCE', `A ${this.kind} resource cannot have an example.`)
    }
    this._example = example
    this.onChange()
  }
  setShowPreview(showPreview: boolean): void {
    this.lock.assertEditable()
    if (this.kind !== 'configuration') {
      throw new DomainError('INVALID_RESOURCE', `A ${this.kind} resource cannot show a preview.`)
    }
    this._showPreview = showPreview
    this.onChange()
  }
  // Free text stored as typed, like the name. Entry sections are not re-checked here: a format that is not ini/toml keeps
  // the stored sections, and Workspace.setConfigEntries rejects them on the next edit.
  setFormat(format: string): void {
    this.lock.assertEditable()
    if (!hasFormat(this.kind)) {
      throw new DomainError('INVALID_RESOURCE', `A ${this.kind} resource cannot have a format.`)
    }
    this._format = format
    this.onChange()
  }
  // Workspace.setConfigEntries assigns ids and checks type ids; this class only guards the kind.
  // Does not notify, because the components listing this configuration must update their port nodes in the same step.
  setEntries(entries: readonly ConfigEntry[]): void {
    this.lock.assertEditable()
    if (this._entries === null) {
      throw new DomainError('INVALID_RESOURCE', `A ${this.kind} resource cannot have entries.`)
    }
    this._entries = entries.map((e) => ({ ...e }))
  }
  // Stored as typed, like the remote.
  setPath(path: string): void {
    this.lock.assertEditable()
    if (this.kind !== 'directory') {
      throw new DomainError('INVALID_RESOURCE', `A ${this.kind} resource cannot have a path.`)
    }
    this._path = path
    this.onChange()
  }
  // Workspace.setMembers validates the ids; this class only guards the kind.
  // Does not notify, because Workspace notifies once, and removeFromRegistry drops ids inside another notification.
  setMembers(ids: readonly string[]): void {
    this.lock.assertEditable()
    if (this._members === null) {
      throw new DomainError('INVALID_RESOURCE', `A ${this.kind} resource cannot have members.`)
    }
    this._members = ResourceMembers.dedupe(ids)
  }
  // Workspace.setResourceType checks the id against the catalog; this class only guards the kind.
  setType(typeId: string): void {
    this.lock.assertEditable()
    if (!RESOURCE_KINDS[this.kind].typed) {
      throw new DomainError('INVALID_RESOURCE', `A ${this.kind} resource cannot have a data type.`)
    }
    this._typeId = typeId
    this.onChange()
  }
}
