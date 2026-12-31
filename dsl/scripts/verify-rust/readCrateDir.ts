import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// The crate's Cargo.toml and .rs files, keyed by '/' path relative to the folder.
const SKIP = new Set(['target', '.git', 'node_modules'])
export function readCrateDir(root: string): Map<string, string> {
  const files = new Map<string, string>()
  const walk = (dir: string, prefix: string): void => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name)
      if (statSync(full).isDirectory()) { if (!SKIP.has(name)) walk(full, `${prefix}${name}/`) }
      else if (prefix + name === 'Cargo.toml' || name.endsWith('.rs')) files.set(prefix + name, readFileSync(full, 'utf8'))
    }
  }
  walk(root, '')
  return files
}
