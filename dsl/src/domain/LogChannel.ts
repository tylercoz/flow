// Components refer to a LogChannel by id, so renaming one updates every component that writes to it.
export type LogChannel = { id: string; name: string }
