// One key-value pair of a configuration Resource. The value is free text, and typeId names its Data Type
// (null when untyped), so renaming a type updates every entry that uses it.
export type ConfigEntry = { id: string; key: string; value: string; typeId: string | null; note: string }
// An entry not yet in the model; Workspace.setConfigEntries assigns its id.
export type NewConfigEntry = Omit<ConfigEntry, 'id'> & { id?: string }
