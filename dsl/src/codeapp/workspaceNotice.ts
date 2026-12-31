import type { FactList } from '../facts/types'

export interface WorkspaceNotice { title: string; members: string[]; advice: string }

// Member folders come from the Cargo.toml `members = [...]` list when we have it, else from the problem text
// (words that look like folder paths after a colon). shortcut: globs such as "crates/*" are listed as written.
function membersOf(toml: string | undefined, text: string): string[] {
  const list = toml?.match(/\bmembers\s*=\s*\[([^\]]*)\]/)?.[1]
  const fromToml = list ? [...list.matchAll(/["']([^"']+)["']/g)].map((m) => m[1]) : []
  if (fromToml.length > 0) return fromToml
  const after = text.includes(':') ? text.slice(text.indexOf(':') + 1) : ''
  return after.split(/[\s,;]+/).map((w) => w.replace(/^[`"'(]+|[`"'.)]+$/g, '')).filter((w) => /^[\w.-]+(\/[\w.*-]+)*$/.test(w) && w.length > 1)
}

/** An alert for a folder that is a Cargo workspace or has no crate root; null when the crate read fine. */
export function workspaceNotice(list: FactList, cargoToml?: string): WorkspaceNotice | null {
  // A folder of crates without its own Cargo.toml (ripgrep's crates/): the reader names the crate folders it found.
  const folder = cargoToml === undefined ? list.problems.find((p) => (p.members?.length ?? 0) > 0) : undefined
  if (folder) return { title: `This folder holds ${folder.members!.length} crates: pick one`, members: [...folder.members!], advice: 'Open one of these folders.' }
  const problem = list.problems.find((p) => /workspace/i.test(p.message))
  const isWorkspace = problem !== undefined || (cargoToml !== undefined && /^\s*\[workspace\]/m.test(cargoToml) && !/^\s*\[package\]/m.test(cargoToml))
  const noRoot = list.nodes.length <= 1 && list.problems.some((p) => /no src\/lib\.rs or src\/main\.rs/.test(p.message))
  if (!isWorkspace && !noRoot) return null
  const members = isWorkspace ? membersOf(cargoToml, problem?.message ?? '') : []
  return isWorkspace
    ? { title: 'This folder is a Cargo workspace', members, advice: 'Pick one member folder.' }
    : { title: 'No crate root found (no src/lib.rs or src/main.rs)', members: [], advice: 'Pick the folder that holds one crate (the one with its own Cargo.toml and src).' }
}

/** The reader's problem when the folder has no Cargo.toml (its wording is still being settled), shown as an alert. */
export function missingCargo(list: FactList): string | null {
  const p = list.problems.find((q) => /no Cargo\.toml found|Cargo\.toml not found/i.test(q.message))
  return p ? `No Cargo.toml found in this folder. Pick the crate folder (the one with Cargo.toml).` : null
}
