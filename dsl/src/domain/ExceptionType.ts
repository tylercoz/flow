// Components refer to an ExceptionType by id, so renaming one updates every component that can return it. The note is omitted when empty, so older data round-trips.
export type ExceptionType = { id: string; name: string; note?: string }
