import type { Diagram } from '../domain/Diagram'
import type { Resource } from '../domain/Resource'
import type { Workspace } from '../domain/Workspace'
import type { WorkspaceSnapshot } from '../domain/WorkspaceSnapshot'
import { freeOrigin } from './freeOrigin'
import { PersistenceError } from './PersistenceError'
import type { WorkspaceSerializer } from './WorkspaceSerializer'

export type ImportSource = {
  snapshot: WorkspaceSnapshot
  projectName: string
  components: { id: string; name: string }[]
}

export interface TextFileReader {
  /** Null when the user cancels the picker. */
  readText(accept: string): Promise<string | null>
}

// Reads another project file and copies chosen components into the open project.
export class ProjectImporter {
  private readonly serializer: WorkspaceSerializer
  private readonly files: TextFileReader

  constructor(serializer: WorkspaceSerializer, files: TextFileReader) {
    this.serializer = serializer
    this.files = files
  }

  /** Null when the user cancels. Throws PersistenceError for a file this version cannot read; nothing is changed. */
  async read(): Promise<ImportSource | null> {
    const text = await this.files.readText('.json,application/json')
    if (text === null) return null
    let snapshot: WorkspaceSnapshot
    try {
      snapshot = this.serializer.deserialize(JSON.parse(text))
    } catch (e) {
      if (e instanceof PersistenceError) throw new PersistenceError(`Could not import: ${e.message}`, { cause: e })
      if (e instanceof SyntaxError) throw new PersistenceError('Could not import: the file is not valid JSON.', { cause: e })
      throw e
    }
    return {
      snapshot,
      projectName: snapshot.project.name,
      components: snapshot.resources.filter((r) => r.kind === 'component').map((r) => ({ id: r.id, name: r.name || 'Unnamed' })),
    }
  }

  // Throws DomainError before any change when an id is not a component of the file.
  import(source: ImportSource, componentIds: readonly string[], workspace: Workspace, into: Diagram): Resource[] {
    return workspace.importComponents(source.snapshot, componentIds, into, freeOrigin(into))
  }
}
