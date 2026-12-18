// One entry of a configuration Resource. typeIds name its Data Types (empty when untyped), so renaming a type
// updates every entry that uses it. `nullable`, `options`, `default`, `section` and `definesEnvVariableId` are omitted when empty,
// so older data round-trips. See ConfigEntryRules for how they relate.
export type ConfigEntry = {
  id: string
  key: string
  typeIds: string[]
  nullable?: boolean
  note: string
  options?: string[]
  default?: string
  section?: string
  definesEnvVariableId?: string
}
// An entry not yet in the model; Workspace.setConfigEntries assigns its id.
export type NewConfigEntry = Omit<ConfigEntry, 'id'> & { id?: string }
