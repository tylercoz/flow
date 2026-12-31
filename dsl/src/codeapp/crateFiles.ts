import { sortPaths } from '../facts/factIds'

/** A file the user picked: the path as the browser gave it, and a way to read its text. */
export interface PickedFile {
  readonly path: string
  readonly read: () => Promise<string>
}

const SKIPPED_DIRS = new Set(['target', '.git', 'node_modules'])

/** '\' to '/', no leading './' or '/'. */
export function normalisePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^(\.?\/)+/, '')
}

/**
 * A folder input reports 'crate/src/lib.rs'; a directory walk reports 'src/lib.rs'. Dropping the first segment
 * when every path shares it makes both mean the same crate-relative path.
 */
export function stripCommonRoot(paths: readonly string[]): string[] {
  const first = paths[0]?.split('/')[0]
  if (!first || !paths.every((p) => p.includes('/') && p.split('/')[0] === first)) return [...paths]
  return paths.map((p) => p.slice(first.length + 1))
}

/** Keeps every Cargo.toml and .rs file outside build and VCS folders; returns text by path, sorted. */
export async function readCrateFiles(picked: readonly PickedFile[], rootIsIncluded = false): Promise<Record<string, string>> {
  const normal = picked.map((f) => ({ path: normalisePath(f.path), read: f.read }))
  const rels = rootIsIncluded ? stripCommonRoot(normal.map((f) => f.path)) : normal.map((f) => f.path)
  const kept = normal
    .map((f, i) => ({ path: rels[i], read: f.read }))
    .filter((f) => !f.path.split('/').some((s) => SKIPPED_DIRS.has(s)) && (f.path.split('/').pop() === 'Cargo.toml' || f.path.endsWith('.rs')))
  const out: Record<string, string> = {}
  const byPath = new Map(kept.map((f) => [f.path, f]))
  for (const p of sortPaths([...byPath.keys()])) out[p] = await byPath.get(p)!.read()
  return out
}

/** Files from an `<input webkitdirectory>`. */
export function fromInput(files: FileList): PickedFile[] {
  return [...files].map((f) => ({ path: f.webkitRelativePath || f.name, read: () => f.text() }))
}

/** Files from `showDirectoryPicker`; walks every folder except the skipped ones. */
export async function fromDirectory(dir: FileSystemDirectoryHandle, prefix = ''): Promise<PickedFile[]> {
  const out: PickedFile[] = []
  for await (const [name, handle] of dir.entries() as AsyncIterable<[string, FileSystemHandle]>) {
    if (handle.kind === 'directory') {
      if (!SKIPPED_DIRS.has(name)) out.push(...(await fromDirectory(handle as FileSystemDirectoryHandle, `${prefix}${name}/`)))
    } else {
      out.push({ path: `${prefix}${name}`, read: async () => (await (handle as FileSystemFileHandle).getFile()).text() })
    }
  }
  return out
}
