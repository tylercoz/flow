export const EXTENSION = '.flow'
// The name a project made of one text gets, such as one saved before projects had several files.
export const DEFAULT_FILE = `main${EXTENSION}`
// Characters a file system rejects, since a file name becomes the name of a downloaded file.
const FORBIDDEN = /[\\/:*?"<>|]/
// What the user typed, trimmed and given the extension when it has none.
export function normalizeFileName(input: string): string {
  const name = input.trim()
  return name.toLowerCase().endsWith(EXTENSION) ? name : `${name}${EXTENSION}`
}
// Names for files that come from outside (Import), each with the extension and none the same as another, ignoring case.
export function uniqueFileNames(inputs: readonly string[]): string[] {
  const taken: string[] = []
  for (const input of inputs) {
    // The picker also takes .txt; that extension gives way to ours instead of becoming part of the name.
    const name = normalizeFileName(input.replace(new RegExp(FORBIDDEN.source, 'g'), '-').replace(/\.txt$/i, ''))
    const stem = name.slice(0, -EXTENSION.length) || 'file'
    let candidate = `${stem}${EXTENSION}`
    for (let n = 2; fileNameProblem(candidate, taken); n++) candidate = `${stem}-${n}${EXTENSION}`
    taken.push(candidate)
  }
  return taken
}
// Why `name` cannot be used next to `others`, or null when it can. Case is ignored, because the files of an export are
// written side by side on file systems that ignore it.
export function fileNameProblem(name: string, others: readonly string[]): string | null {
  if (name.length <= EXTENSION.length) return 'A file needs a name'
  if (FORBIDDEN.test(name)) return 'A file name cannot contain \\ / : * ? " < > |'
  if (others.some((o) => o.toLowerCase() === name.toLowerCase())) return `There is already a file named ${name}`
  return null
}
